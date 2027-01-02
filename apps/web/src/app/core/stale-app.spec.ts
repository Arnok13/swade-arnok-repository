import { isMissingChunk } from './stale-app';

describe('isMissingChunk', () => {
  it.each([
    'Failed to fetch dynamically imported module: http://localhost:4200/chunk-A.js',
    'error loading dynamically imported module',
    'Importing a module script failed.',
  ])('recognises a page left open across a rebuild: %s', (message) => {
    expect(isMissingChunk(new TypeError(message))).toBe(true);
  });

  it('leaves other navigation errors alone', () => {
    expect(isMissingChunk(new Error('boom'))).toBe(false);
    expect(isMissingChunk(undefined)).toBe(false);
  });
});
