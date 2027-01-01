import { BadRequestException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type FoundryScan,
  type GameElement,
  type ImportedSource,
  type Source,
  SOURCES,
} from '@swade-repo/rules';
import type { Model } from 'mongoose';
import { ELEMENT_MODEL, type ElementRecord, SOURCE_MODEL } from './content.schema.js';
import { findDataPath, findModules, readElements } from './foundry-reader.js';

@Injectable()
export class FoundryService {
  constructor(
    @InjectModel(ELEMENT_MODEL) private readonly elements: Model<ElementRecord>,
    @InjectModel(SOURCE_MODEL) private readonly sources: Model<ImportedSource>,
  ) {}

  async scan(path: unknown): Promise<FoundryScan> {
    // L'explorateur Windows copie les chemins entre guillemets.
    const cleaned = typeof path === 'string' ? path.trim().replace(/^"(.*)"$/, '$1') : '';
    if (!cleaned) reject('foundry.path.required');
    const dataPath = await findDataPath(cleaned);
    if (!dataPath) reject('foundry.path.invalid');
    return { dataPath, modules: await findModules(dataPath) };
  }

  async import(path: unknown, requested: unknown): Promise<ImportedSource[]> {
    const sources = Array.isArray(requested) ? SOURCES.filter((source) => requested.includes(source)) : [];
    if (!sources.length || sources.length !== (requested as unknown[]).length) reject('foundry.source.required');

    const { dataPath, modules } = await this.scan(path);
    const wanted = sources.map((source) => modules.find((module) => module.source === source));

    // Tout est lu avant d'écrire : un échec de lecture laisse la base intacte.
    const contents = [];
    for (const module of wanted) {
      if (!module) reject('foundry.module.missing');
      contents.push({ module, elements: await read(dataPath, module.source) });
    }

    const imported: ImportedSource[] = [];
    for (const { module, elements } of contents) {
      const counts: ImportedSource['counts'] = {};
      for (const { kind } of elements) counts[kind] = (counts[kind] ?? 0) + 1;
      const summary = { ...module, importedAt: new Date().toISOString(), counts };

      await this.elements.deleteMany({ source: module.source });
      await this.elements.insertMany(elements);
      await this.sources.replaceOne({ source: module.source }, { ...summary }, { upsert: true });
      imported.push(summary);
    }
    return imported;
  }

  async imported(): Promise<ImportedSource[]> {
    const documents = await this.sources.find().lean();
    return SOURCES.flatMap((source) => documents.filter((document) => document.source === source)).map(
      ({ source, title, version, importedAt, counts }) => ({ source, title, version, importedAt, counts }),
    );
  }
}

/** Un module vide ou illisible ne doit pas effacer le contenu déjà importé. */
async function read(dataPath: string, source: Source): Promise<GameElement[]> {
  const elements = await readElements(dataPath, source).catch(() => []);
  if (!elements.length) {
    throw new UnprocessableEntityException({ anomalies: [{ code: 'foundry.read-failed', severity: 'error' }] });
  }
  return elements;
}

function reject(code: string): never {
  throw new BadRequestException({ anomalies: [{ code, severity: 'error' }] });
}
