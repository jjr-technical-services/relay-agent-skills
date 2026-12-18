import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { build } from '../scripts/build-directory-plugin.mjs';

test('directory edition meets Claude directory file, size and field rules', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'relay-directory-test-'));
  try {
    const { problems, textBytes } = await build(dir);
    assert.deepEqual(problems, []);
    assert.ok(textBytes <= 500 * 1024);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
