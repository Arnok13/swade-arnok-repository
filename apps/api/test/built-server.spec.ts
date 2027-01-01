import { type ChildProcess, execSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Vitest tolère des imports que Node refuse : on vérifie le serveur réellement compilé.
const root = fileURLToPath(new URL('..', import.meta.url));
const port = 3999;

describe('compiled server', () => {
  let mongo: MongoMemoryServer;
  let server: ChildProcess | undefined;

  beforeAll(async () => {
    execSync('npm run build', { cwd: root, stdio: 'pipe' });
    mongo = await MongoMemoryServer.create();
  });

  afterAll(async () => {
    server?.kill();
    await mongo?.stop();
  });

  it('starts under Node and answers the health check', async () => {
    server = spawn(process.execPath, ['dist/main.js'], {
      cwd: root,
      env: { ...process.env, MONGO_URI: mongo.getUri(), PORT: String(port) },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let errors = '';
    server.stderr?.on('data', (chunk) => (errors += chunk));

    const url = `http://127.0.0.1:${port}/api/health`;
    const healthy = expect.poll(() => fetch(url).then((r) => r.status), { timeout: 20_000 }).toBe(200);
    const crashed = once(server, 'exit').then(() => Promise.reject(new Error(errors)));

    await Promise.race([healthy, crashed]);
  }, 30_000);
});
