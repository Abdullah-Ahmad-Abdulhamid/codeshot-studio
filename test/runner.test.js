const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const { startRun, dedent, supportsRun, missingFromContext } = require('../out/runner');
const { parseRanges, toParts, riskyLines } = require('../out/context');
const Output = require('../media/output');
const { needs, run } = require('./helpers');

test('only the selected line runs', needs.python, async () => {
  const r = await run('print("CodeShot")');
  assert.deepStrictEqual([r.output, r.exitCode], ['CodeShot', 0]);
});
test('multi-line, indented and JavaScript selections', needs.python, async () => {
  assert.strictEqual((await run('    for i in range(2):\n        print(i)')).output, '0\n1');
  assert.strictEqual((await run('console.log([1,\n 2].length)', 'javascript')).output, '2');
  assert.strictEqual(dedent('  a\n\n    b'), 'a\n\n  b');
});
test('no output, failures and partial selections are reported honestly', needs.python, async () => {
  assert.strictEqual((await run('x = 1')).output, '');
  const missing = await run('print(total)');
  assert.strictEqual(missing.exitCode, 1);
  assert.match((await run('print(')).output, /SyntaxError/);
  const both = await run('import sys\nprint("out")\nprint("err", file=sys.stderr)\nsys.exit(3)');
  assert.deepStrictEqual([both.exitCode, both.output.split('\n').sort()], [3, ['err', 'out']]);
});
test('long runs are stopped and unsupported languages rejected', needs.python, async () => {
  const r = await run('import time\nprint("start")\ntime.sleep(60)', 'python', 1500);
  assert.ok(r.timedOut);
  assert.strictEqual(r.output, 'start');
  assert.ok(!supportsRun('csharp'));
  const bad = startRun({ language: 'python', fileName: 'p.py', selection: { code: 'x', line: 1 } },
    { cwd: os.tmpdir(), timeoutMs: 1000, interpreters: { python: 'no-such-bin' } });
  await assert.rejects(bad.done, /not found/);
});

test('input(): the reported program, with prompt and typed text in the transcript', needs.python, async () => {
  const code = 'first_name, city, age = input(\n    "Enter your name, your city name, your age::: "\n).split()\n\nprint(f"Welcome {first_name}, your age is : {age}, you live in : {city}")';
  const r = await run(code, 'python', 10000, { inputs: ['Alex Springfield 30'] });
  assert.strictEqual(r.output, 'Enter your name, your city name, your age::: Alex Springfield 30\nWelcome Alex, your age is : 30, you live in : Springfield');
  assert.deepStrictEqual([r.exitCode, r.waits], [0, 1]);
});
test('sequential, numeric, looped, empty and Arabic input', needs.python, async () => {
  const code = 'a = int(input("a: "))\nb = float(input("b: "))\nprint(a + b)\nfor i in range(2):\n    print("got", repr(input()))\nprint(input("اسمك: "))';
  const r = await run(code, 'python', 10000, { inputs: ['2', '0.5', '', 'x', 'سلمى ☕'] });
  assert.strictEqual(r.output, "a: 2\nb: 0.5\n2.5\n\ngot ''\nx\ngot 'x'\nاسمك: سلمى ☕\nسلمى ☕");
  assert.strictEqual(r.exitCode, 0);
});
test('waiting for input does not count towards the time limit', needs.python, async () => {
  let session;
  session = startRun({ language: 'python', fileName: 'p.py', selection: { code: 'print(input())', line: 1 } },
    { cwd: os.tmpdir(), timeoutMs: 800, onUpdate: u => { if (u.waiting) setTimeout(() => session.send('late'), 1500); } });
  const r = await session.done;
  assert.deepStrictEqual([r.timedOut, r.exitCode], [false, 0]);
});
test('cancel kills the process and keeps real partial output', needs.python, async () => {
  let session;
  session = startRun({ language: 'python', fileName: 'p.py', selection: { code: 'print("a")\ninput("? ")', line: 1 } },
    { cwd: os.tmpdir(), timeoutMs: 10000, onUpdate: u => { if (u.waiting) session.cancel(); } });
  const r = await session.done;
  assert.deepStrictEqual([r.cancelled, r.output], [true, 'a\n?']);
});
test('input works for JavaScript', async () => {
  const js = "require('readline').createInterface({input: process.stdin}).once('line', l => { console.log('hi', l); process.exit(0); })";
  assert.match((await run(js, 'javascript', 10000, { inputs: ['Ab'] })).output, /hi Ab$/);
});
test('input works for Bash', needs.bash, async () => {
  assert.match((await run('read x; echo "got $x"', 'shellscript', 20000, { inputs: ['7'] })).output, /got 7$/);
});
test('end of input lets a program that reads everything finish', needs.python, async () => {
  let session, sent = false;
  session = startRun({ language: 'python', fileName: 'p.py', selection: { code: 'import sys\nprint(len(sys.stdin.read()))', line: 1 } },
    { cwd: os.tmpdir(), timeoutMs: 10000, onUpdate: u => { if (u.waiting && !sent) { sent = true; setImmediate(() => { session.send('ab'); session.endInput(); }); } } });
  assert.strictEqual((await session.done).output, 'ab\n3');
});

const SCRIPT = `import math
print("setup noise")
def double(x): return x * 2
class Box: pass
y_train = [1000, 2000, 3000]
totals = {}
totals["sum"] = sum(y_train)`;
const context = toParts(SCRIPT, [[1, 6]]);

test('context: earlier imports, variables, functions and classes; setup output excluded', needs.python, async () => {
  const silent = await run("totals['sum'] = sum(y_train)", 'python', 20000, { context, line: 7 });
  assert.deepStrictEqual([silent.exitCode, silent.output, silent.setupFailed], [0, '', false]);
  const r = await run('print(double(3), Box.__name__, math.floor(2.5), y_train[0])', 'python', 20000, { context, line: 7 });
  assert.strictEqual(r.output, '6 Box 2 1000');
});
test('context works for JavaScript', async () => {
  const r = await run('console.log(x * 2)', 'javascript', 20000, { context: [{ line: 1, code: 'const x = 2\nconsole.log("noise")' }], line: 5 });
  assert.strictEqual(r.output, '4');
});
test('context works for Bash', needs.bash, async () => {
  const r = await run('echo $x', 'shellscript', 20000, { context: [{ line: 1, code: 'x=2; echo noise' }], line: 5 });
  assert.strictEqual(r.output, '2');
});
test('PowerShell: output, context and exit code', needs.powershell, async () => {
  const r = await run('Write-Output $x', 'powershell', 60000, { context: [{ line: 1, code: '$x = 2\nWrite-Output "noise"' }], line: 5 });
  assert.deepStrictEqual([r.output, r.exitCode], ['2', 0]);
  assert.strictEqual((await run('exit 3', 'powershell', 60000)).exitCode, 3);
});
test('errors keep original line numbers; a failing context is reported', needs.python, async () => {
  const r = await run('print(y_train)', 'python', 10000, { line: 358 });
  assert.match(r.output, /File "p.py", line 358[\s\S]*print\(y_train\)[\s\S]*NameError/);
  assert.doesNotMatch(r.output, /_codeshot|<string>/);
  const bad = await run('print(1)', 'python', 10000, { context: [{ line: 3, code: '1 / 0' }], line: 9 });
  assert.ok(bad.setupFailed);
  assert.match(bad.output, /line 3[\s\S]*ZeroDivisionError/);
});
test('missing-context suggestion only for names the file defines earlier', () => {
  const error = "NameError: name 'y_train' is not defined";
  assert.strictEqual(missingFromContext(error, SCRIPT), 'y_train');
  assert.strictEqual(missingFromContext(error.replace('y_train', 'y_trian'), SCRIPT), undefined);
  assert.strictEqual(missingFromContext("NameError: name 'math' is not defined", SCRIPT), 'math');
});
test('context ranges are validated and large files are sliced, not run whole', () => {
  assert.deepStrictEqual(parseRanges('1-3, 4, 8-9', 10), [[1, 4], [8, 9]]);
  assert.strictEqual(typeof parseRanges('1-10', 10), 'string');
  assert.strictEqual(typeof parseRanges('all', 10), 'string');
  const big = Array.from({ length: 5000 }, (_, i) => `v${i} = ${i}`).join('\n');
  assert.strictEqual(toParts(big, [[2, 3]])[0].code, 'v1 = 1\nv2 = 2');
  assert.deepStrictEqual(riskyLines([{ line: 40, code: 'x = 1\nmodel.fit(X, y)' }]), [41]);
});
test('temporary folders are removed', needs.python, async () => {
  const folders = () => fs.readdirSync(os.tmpdir()).filter(n => /^codeshot-\w{6}$/.test(n));
  const before = folders();
  await run('print(1)');
  assert.deepStrictEqual(folders().filter(n => !before.includes(n)), []);
});
test('output origin and line selection', () => {
  assert.strictEqual(Output.describe('full', 'a\nb', 'a\nb').chip, 'Full output');
  assert.strictEqual(Output.describe('full', 'b', 'a\nb\nc').chip, 'Selected lines');
  assert.deepStrictEqual(Output.describe('selection', 'z', 'a'), { chip: 'Edited', text: 'Edited by you after capture', verified: false });
  assert.strictEqual(Output.keepLines('Hello\nCodeShot\nPython', 8, 10), 'CodeShot');
});
