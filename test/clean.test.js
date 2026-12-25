const test = require('node:test');
const assert = require('node:assert');
const { cleanOutput } = require('../out/terminal/clean');
const { highlight } = require('../out/highlight');

test('strips colors and shell marks, keeps indentation', () =>
  assert.strictEqual(cleanOutput('\x1b]633;C\x07\x1b[32m  ok\x1b[0m\r\nnext\r\n'), '  ok\nnext'));
test('keeps the last progress frame', () =>
  assert.strictEqual(cleanOutput('10%\r50%\r100%\r\n'), '100%'));
test('highlights C# and falls back for unknown languages', async () => {
  assert.ok((await highlight('var x = 1;', 'csharp')).lines[0].length > 1);
  assert.match((await highlight('abc', 'nope')).language, /no highlighting/);
});
