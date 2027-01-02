import { BadRequestException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type FoundryScan,
  type ImportedSource,
  isPackSource,
  type PackSource,
  type Source,
  SOURCES,
} from '@swade-repo/rules';
import type { Model } from 'mongoose';
import { DOCUMENT_MODEL, type DocumentRecord, ELEMENT_MODEL, type ElementRecord, SOURCE_MODEL } from './content.schema.js';
import {
  countKinds,
  findDataPath,
  findModules,
  findPacks,
  type ImportedElement,
  readElements,
  readWorldPack,
} from './foundry-reader.js';

@Injectable()
export class FoundryService {
  constructor(
    @InjectModel(ELEMENT_MODEL) private readonly elements: Model<ElementRecord>,
    @InjectModel(SOURCE_MODEL) private readonly sources: Model<ImportedSource>,
    @InjectModel(DOCUMENT_MODEL) private readonly documents: Model<DocumentRecord>,
  ) {}

  async scan(path: unknown): Promise<FoundryScan> {
    const dataPath = await locate(path);
    return { dataPath, modules: await findModules(dataPath), packs: await findPacks(dataPath) };
  }

  async import(path: unknown, requested: unknown): Promise<ImportedSource[]> {
    const asked = Array.isArray(requested) ? [...new Set<unknown>(requested)] : [];
    const sources = SOURCES.filter((source) => asked.includes(source));
    const packs = asked.filter(isPackSource);
    if (!asked.length || sources.length + packs.length !== asked.length) reject('foundry.source.required');

    const dataPath = await locate(path);
    // Tout est lu avant d'écrire : un échec de lecture laisse la base intacte.
    const contents: Content[] = [];
    const modules = await findModules(dataPath);
    for (const source of sources) {
      const module = modules.find((candidate) => candidate.source === source);
      if (!module) reject('foundry.module.missing');
      contents.push({ info: module, elements: await read(() => readElements(dataPath, source)) });
    }
    for (const source of packs) contents.push(await readPackContent(dataPath, source));

    const imported: ImportedSource[] = [];
    for (const { info, elements } of contents) {
      const summary = { ...info, importedAt: new Date().toISOString(), counts: countKinds(elements) };

      await this.elements.deleteMany({ source: info.source });
      await this.elements.insertMany(elements.map(({ original: _original, ...element }) => element));
      await this.documents.deleteMany({ source: info.source });
      await this.documents.insertMany(
        elements.map(({ source, foundryId, original }) => ({ source, foundryId, json: JSON.stringify(original) })),
      );
      await this.sources.replaceOne({ source: info.source }, { ...summary }, { upsert: true });
      imported.push(summary);
    }
    return imported;
  }

  /** Les modules officiels d'abord, puis les compendiums personnels, par monde. */
  async imported(): Promise<ImportedSource[]> {
    const documents = await this.sources.find().lean();
    const official = SOURCES.flatMap((source) => documents.filter((document) => document.source === source));
    const personal = documents
      .filter((document) => isPackSource(document.source))
      .sort((a, b) => (a.world ?? '').localeCompare(b.world ?? '', 'fr') || a.title.localeCompare(b.title, 'fr'));

    return [...official, ...personal].map(({ source, title, version, world, importedAt, counts }) => ({
      source,
      title,
      version,
      ...(world && { world }),
      importedAt,
      counts,
    }));
  }
}

interface Content {
  info: Pick<ImportedSource, 'source' | 'title' | 'version' | 'world'>;
  elements: ImportedElement[];
}

async function locate(path: unknown): Promise<string> {
  // L'explorateur Windows copie les chemins entre guillemets.
  const cleaned = typeof path === 'string' ? path.trim().replace(/^"(.*)"$/, '$1') : '';
  if (!cleaned) reject('foundry.path.required');
  const dataPath = await findDataPath(cleaned);
  if (!dataPath) reject('foundry.path.invalid');
  return dataPath;
}

async function readPackContent(dataPath: string, source: PackSource): Promise<Content> {
  let world = '';
  let title = '';
  const elements = await read(async () => {
    const pack = await readWorldPack(dataPath, source);
    if (!pack) return undefined;
    ({ world, title } = pack);
    return pack.elements;
  });
  return { info: { source, title, world, version: '' }, elements };
}

/** Un module ou un compendium vide ou illisible ne doit pas effacer le contenu déjà importé. */
async function read(load: () => Promise<ImportedElement[] | undefined>): Promise<ImportedElement[]> {
  const elements = await load().catch(() => []);
  if (!elements) reject('foundry.module.missing');
  if (!elements.length) {
    throw new UnprocessableEntityException({ anomalies: [{ code: 'foundry.read-failed', severity: 'error' }] });
  }
  return elements;
}

function reject(code: string): never {
  throw new BadRequestException({ anomalies: [{ code, severity: 'error' }] });
}
