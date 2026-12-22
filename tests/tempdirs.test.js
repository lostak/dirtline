// Tests run on Windows too (the desktop's gate): temp folders come from os.tmpdir(), because /tmp doesn't exist there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

test('no unit test hardcodes /tmp', () => {
  const dir = new URL('./', import.meta.url), hard = /['"`]\/tmp\b/;
  assert.ok(hard.test("mkdtempSync('/" + "tmp/x-')"), 'the check catches the old form');
  const files = readdirSync(dir).filter((f) => f.endsWith('.test.js'));
  assert.ok(files.length > 10, `found the tests (${files.length})`);
  assert.deepEqual(files.filter((f) => hard.test(readFileSync(new URL(f, dir), 'utf8'))), []);
});
