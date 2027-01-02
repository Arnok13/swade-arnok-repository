import {
  type AbilityValue,
  applyAbilityValues,
  type ElementCounts,
  type ElementSource,
  type FoundryDocument,
  type FoundryScan,
  isPackSource,
  type PackSource,
  type FoundryModule,
  FOUNDRY_MODULES,
  type GameElement,
  parseAbilityValues,
  type Source,
  SOURCES,
  toElement,
} from '@swade-repo/rules';
import { ClassicLevel } from 'classic-level';
import { cp, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';

interface Manifest {
  title?: string;
  version?: string;
  system?: string;
  packs?: Pack[];
}

interface Pack {
  name?: string;
  label?: string;
  type?: string;
  system?: string;
  path?: string;
}

/**
 * Dossier `Data` désigné par un chemin : ce dossier lui-même, son parent,
 * ou le dossier utilisateur dont `Config/options.json` indique où sont les données.
 */
export async function findDataPath(path: string): Promise<string | undefined> {
  const options = await readJson<{ dataPath?: string }>(join(path, 'Config', 'options.json'));
  const roots = [options?.dataPath, path].filter((root): root is string => !!root);

  for (const candidate of roots.flatMap((root) => [join(root, 'Data'), resolve(root)])) {
    if (await isDirectory(join(candidate, 'modules'))) return candidate;
  }
  return undefined;
}

/** Emplacement habituel des données de Foundry sur ce poste. */
export function defaultFoundryPath(): Promise<string | undefined> {
  const base =
    process.platform === 'win32'
      ? (process.env['LOCALAPPDATA'] ?? join(homedir(), 'AppData', 'Local'))
      : process.platform === 'darwin'
        ? join(homedir(), 'Library', 'Application Support')
        : join(homedir(), '.local', 'share');
  return findDataPath(join(base, 'FoundryVTT'));
}

export async function findModules(dataPath: string): Promise<FoundryModule[]> {
  const modules: FoundryModule[] = [];
  for (const source of SOURCES) {
    const manifest = await readManifest(dataPath, source);
    if (manifest) {
      modules.push({ source, title: manifest.title ?? FOUNDRY_MODULES[source], version: manifest.version ?? '' });
    }
  }
  return modules;
}

/** L'élément, et son document d'origine, gardé pour l'export vers Foundry. */
export type ImportedElement = GameElement & { original?: FoundryDocument };

/** Lit une copie des compendiums : l'installation Foundry n'est jamais ouverte en écriture. */
export async function readElements(dataPath: string, source: Source): Promise<ImportedElement[]> {
  const moduleDirectory = resolve(dataPath, 'modules', FOUNDRY_MODULES[source]);
  const packs = (await readManifest(dataPath, source))?.packs ?? [];
  const elements: ImportedElement[] = [];
  /** Coûts des capacités d'ascendance, donnés par les tableaux des journaux de règles. */
  const values: AbilityValue[] = [];

  await withCopies(async (copyOf) => {
    for (const pack of packs) {
      if (pack.type !== 'Item' && pack.type !== 'JournalEntry') continue;
      const copy = await copyOf(moduleDirectory, pack.path);
      if (!copy) continue;
      if (pack.type === 'Item') elements.push(...(await readPack(copy, source)));
      else values.push(...(await readAbilityValues(copy)));
    }
  });
  return applyAbilityValues(elements, values);
}

/** Compendiums d'objets des mondes SWADE qui contiennent de quoi créer un personnage. */
export async function findPacks(dataPath: string): Promise<FoundryScan['packs']> {
  const worlds = await readdir(join(dataPath, 'worlds'), { withFileTypes: true }).catch(() => []);
  const found: FoundryScan['packs'] = [];

  await withCopies(async (copyOf) => {
    for (const { name: world } of worlds.filter((entry) => entry.isDirectory())) {
      for (const { source, directory, path, ...info } of await worldPacks(dataPath, world)) {
        const copy = await copyOf(directory, path);
        // Un compendium abîmé ne doit pas empêcher de lire les autres.
        const elements = copy ? await readPack(copy, source).catch(() => []) : [];
        if (elements.length) found.push({ source, ...info, counts: countKinds(elements) });
      }
    }
  });
  return found.sort((a, b) => a.world.localeCompare(b.world, 'fr') || a.title.localeCompare(b.title, 'fr'));
}

/** Un compendium déclaré par son monde, ou `undefined` s'il n'existe pas. */
export async function readWorldPack(
  dataPath: string,
  source: PackSource,
): Promise<{ world: string; title: string; elements: ImportedElement[] } | undefined> {
  const world = source.slice('world:'.length).split('/')[0]!;
  const pack = (await worldPacks(dataPath, world)).find((candidate) => candidate.source === source);
  if (!pack) return undefined;

  let elements: ImportedElement[] = [];
  await withCopies(async (copyOf) => {
    const copy = await copyOf(pack.directory, pack.path);
    if (copy) elements = await readPack(copy, source);
  });
  return { world: pack.world, title: pack.title, elements };
}

export function countKinds(elements: readonly GameElement[]): ElementCounts {
  const counts: ElementCounts = {};
  for (const { kind } of elements) counts[kind] = (counts[kind] ?? 0) + 1;
  return counts;
}

async function worldPacks(dataPath: string, id: string) {
  const directory = resolve(dataPath, 'worlds', id);
  const manifest = await readJson<Manifest>(join(directory, 'world.json'));
  if (manifest?.system !== 'swade') return [];

  return (manifest.packs ?? []).flatMap(({ name, label, type, system, path }) => {
    const source = `world:${id}/${name}`;
    if (type !== 'Item' || (system && system !== 'swade') || !isPackSource(source)) return [];
    return [{ source, world: manifest.title ?? id, title: label ?? name!, directory, path }];
  });
}

/** Prête une fonction qui copie un compendium dans un dossier temporaire, effacé ensuite. */
async function withCopies(
  use: (copyOf: (root: string, path: string | undefined) => Promise<string | undefined>) => Promise<void>,
): Promise<void> {
  const workspace = await mkdtemp(join(tmpdir(), 'swade-import-'));
  let count = 0;
  try {
    await use(async (root, path) => {
      if (!path) return undefined;
      const original = resolve(root, path);
      // Le manifeste ne doit pas faire lire hors de son module ou de son monde.
      if (!original.startsWith(root + sep) || !(await isDirectory(original))) return undefined;

      const copy = join(workspace, String(count++));
      await cp(original, copy, { recursive: true, filter: (file) => basename(file) !== 'LOCK' });
      return copy;
    });
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

async function readAbilityValues(directory: string): Promise<AbilityValue[]> {
  const db = new ClassicLevel<string, { text?: { content?: string } }>(directory, { valueEncoding: 'json' });
  try {
    const pages = await db.values({ gte: '!journal.pages!', lt: '!journal.pages"' }).all();
    return pages.flatMap(({ text }) =>
      text?.content?.includes('Ancestral Abilities') ? parseAbilityValues(text.content) : [],
    );
  } finally {
    await db.close();
  }
}

async function readPack(directory: string, source: ElementSource): Promise<GameElement[]> {
  const db = new ClassicLevel<string, Record<string, unknown>>(directory, { valueEncoding: 'json' });
  try {
    // Les clés `!items!<id>`, et les effets `!items.effects!<item>.<effet>` qu'ils portent.
    const effects = new Map<string, Record<string, unknown>[]>();
    for (const [key, effect] of await db.iterator({ gte: '!items.effects!', lt: '!items.effects"' }).all()) {
      const item = key.slice('!items.effects!'.length).split('.')[0]!;
      effects.set(item, [...(effects.get(item) ?? []), effect]);
    }
    const documents = await db.values({ gte: '!items!', lt: '!items"' }).all();
    return documents.flatMap((document): ImportedElement[] => {
      // Les « #[CF_tempEntity] » sont des restes du module Compendium Folders.
      if (String(document['name']).startsWith('#[CF_')) return [];
      const own = effects.get(String(document['_id'])) ?? [];
      const element = toElement(source, document, own);
      return element ? [{ ...element, original: { document, effects: own } }] : [];
    });
  } finally {
    await db.close();
  }
}

function readManifest(dataPath: string, source: Source): Promise<Manifest | undefined> {
  return readJson<Manifest>(join(dataPath, 'modules', FOUNDRY_MODULES[source], 'module.json'));
}

async function readJson<T>(path: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

async function isDirectory(path: string): Promise<boolean> {
  return stat(path).then((stats) => stats.isDirectory(), () => false);
}
