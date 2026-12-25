const test = require('node:test');
const assert = require('node:assert');
const S = require('../media/sanitize');

test('commands lose executable and folder paths', () => {
  const cases = {
    '& C:/Users/Bob/AppData/Local/Programs/Python/Python312/python.exe "d:/My Projects/x/main.py"': 'python main.py',
    'C:\\Users\\Bob\\AppData\\Local\\Programs\\Python\\Python312\\python.exe D:\\Projects\\MyFolder\\main.py': 'python main.py',
    'cd /home/bob/app && /usr/bin/python3 main.py': 'python3 main.py',
    '"C:\\Program Files\\nodejs\\node.exe" --out=C:\\Users\\Bob\\o app.js': 'node --out=o app.js',
    'ls C:\\Users\\Bob': 'ls ~',
    'dotnet run': 'dotnet run',
    'curl https://example.com/home/page': 'curl https://example.com/home/page',
  };
  for (const [input, expected] of Object.entries(cases)) assert.strictEqual(S.sanitizeCommand(input), expected, input);
});
test('commands that still name the user are hidden', () =>
  assert.strictEqual(S.sanitizeCommand('ssh bobby@server', ['bobby']), ''));
test('output is masked only on request; prompts are removed', () => {
  const trace = '  File "C:\\Users\\John Smith\\app\\main.py", line 2';
  assert.ok(S.hasPaths(trace));
  assert.strictEqual(S.maskPaths(trace), '  File "main.py", line 2');
  assert.strictEqual(S.stripPrompts('PS C:\\Users\\Bob> python main.py\nHello\nbob@pc:~/x$ \nTotal: 5$'), 'Hello\nTotal: 5$');
});
test('machine name and user@host are masked, normal text is kept', () =>
  assert.strictEqual(S.maskIdentity('DESKTOP-9X\\bob bob@box Hello Bob', ['bob', 'DESKTOP-9X']), '<host> <user>@<host> Hello Bob'));
