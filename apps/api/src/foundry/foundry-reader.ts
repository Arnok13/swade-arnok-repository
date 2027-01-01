import {
  type AbilityValue,
  applyAbilityValues,
  type FoundryModule,
  FOUNDRY_MODULES,
  type GameElement,
  parseAbilityValues,
  type Source,
  SOURCES,
  toElement,
} from '@swade-repo/rules';
import { ClassicLevel } from 'classic-level';
import { cp, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';

interface Manifest {
  title?: string;
  version?: string;
  packs?: { type?: string; path?: string }[];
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

/** Lit une copie des compendiums : l'installation Foundry n'est jamais ouverte en écriture. */
export async function readElements(dataPath: string, source: Source): Promise<GameElement[]> {
  const moduleDirectory = resolve(dataPath, 'modules', FOUNDRY_MODULES[source]);
  const packs = (await readManifest(dataPath, source))?.packs ?? [];
  const workspace = await mkdtemp(join(tmpdir(), 'swade-import-'));
  const elements: GameElement[] = [];
  /** Coûts des capacités d'ascendance, donnés par les tableaux des journaux de règles. */
  const values: AbilityValue[] = [];

  try {
    for (const [index, pack] of packs.entries()) {
      if ((pack.type !== 'Item' && pack.type !== 'JournalEntry') || !pack.path) continue;
      const original = resolve(moduleDirectory, pack.path);
      // Le manifeste ne doit pas faire lire hors de son module.
      if (!original.startsWith(moduleDirectory + sep) || !(await isDirectory(original))) continue;

      const copy = join(workspace, String(index));
      await cp(original, copy, { recursive: true, filter: (file) => basename(file) !== 'LOCK' });
      if (pack.type === 'Item') elements.push(...(await readPack(copy, source)));
      else values.push(...(await readAbilityValues(copy)));
    }
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
  return applyAbilityValues(elements, values);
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

async function readPack(directory: string, source: Source): Promise<GameElement[]> {
  const db = new ClassicLevel<string, Record<string, unknown>>(directory, { valueEncoding: 'json' });
  try {
    // Les clés `!items!<id>`, et les effets `!items.effects!<item>.<effet>` qu'ils portent.
    const effects = new Map<string, Record<string, unknown>[]>();
    for (const [key, effect] of await db.iterator({ gte: '!items.effects!', lt: '!items.effects"' }).all()) {
      const item = key.slice('!items.effects!'.length).split('.')[0]!;
      effects.set(item, [...(effects.get(item) ?? []), effect]);
    }
    const documents = await db.values({ gte: '!items!', lt: '!items"' }).all();
    return documents.flatMap((document) => toElement(source, document, effects.get(String(document['_id']))) ?? []);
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
