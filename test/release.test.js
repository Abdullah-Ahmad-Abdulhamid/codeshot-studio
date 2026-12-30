const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { withVscode } = require('./stub');
const S = require('../media/sanitize');
const root = path.join(__dirname, '..');
const manifest = require('../package.json');

test('published identity and bundle entry point are kept', () => {
  assert.strictEqual(`${manifest.publisher}.${manifest.name}`, 'abdullah-ahmed.codeshot-studio-abdullah');
  assert.ok(fs.existsSync(path.join(root, manifest.main)));
  const bundle = fs.readFileSync(path.join(root, manifest.main), 'utf8');
  assert.doesNotMatch(bundle, /require\(["']shiki|await import\(/);
});

test('the packaged bundle highlights a capture without node_modules', async () => {
  const commands = {}, sent = [], errors = [];
  let receive;
  const event = () => ({ dispose() {} });
  const webview = { cspSource: 'x', asWebviewUri: u => u.path, onDidReceiveMessage: f => { receive = f; }, postMessage: async m => sent.push(m), set html(_) {} };
  const document = { getText: () => 'x = 1', lineAt: () => ({ text: 'x = 1' }), languageId: 'python', uri: { scheme: 'untitled', path: '/a.py', fsPath: '/a.py', toString: () => 'a' } };
  const vscode = {
    ViewColumn: { Beside: 2 }, StatusBarAlignment: { Right: 2 }, Disposable: { from: () => ({ dispose() {} }) },
    Uri: { joinPath: (b, ...p) => ({ path: p.join('/') }) }, env: {},
    commands: { registerCommand: (id, f) => { commands[id] = f; return { dispose() {} }; } },
    workspace: { isTrusted: false, getConfiguration: () => ({ get: (_, d) => d }) },
    window: {
      onDidStartTerminalShellExecution: event, onDidEndTerminalShellExecution: event, onDidChangeTextEditorSelection: event, onDidChangeActiveTextEditor: event,
      createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }), createWebviewPanel: () => ({ webview, onDidDispose() {} }),
      showQuickPick: async items => items.find(i => i.action === 'manual'), showErrorMessage: m => errors.push(m),
      activeTextEditor: { document, selection: { isEmpty: false, start: { line: 0, character: 0 } } },
    },
  };
  withVscode(vscode, () => require('../dist/extension')).activate({ subscriptions: [], extensionUri: { path: '/e', fsPath: '/e' } });
  await commands['codeshot.capture']();
  await receive({ type: 'ready' });
  assert.deepStrictEqual(errors, []);
  assert.ok(sent[0].lines[0].length > 1);
});

test('closing the preview while a run is starting cancels it without errors', async () => {
  let dispose, receive, closed = false, cancelled = false, release;
  const errors = [];
  const webview = { cspSource: 'x', asWebviewUri: u => u.path, onDidReceiveMessage: f => { receive = f; }, set html(_) {},
    postMessage: async () => { if (closed) throw new Error('Webview is disposed'); } };
  const vscode = { ViewColumn: { Beside: 2 }, Uri: { joinPath: () => ({ path: '' }) }, env: {},
    workspace: { getConfiguration: () => ({ get: (_, d) => d }) },
    window: { createWebviewPanel: () => ({ webview, onDidDispose: f => { dispose = f; } }), showErrorMessage: m => errors.push(m) } };
  const { openPreview } = withVscode(vscode, () => require('../out/panel'));
  await openPreview({ extensionUri: {}, subscriptions: [] }, { code: 'x', language: 'python', fileName: 'a.py', startLine: 1 },
    { source: 'selection', command: '', output: '', note: '' },
    { run: () => new Promise(resolve => { release = () => resolve({ session: { cancel: () => { cancelled = true; } }, result: new Promise(() => {}) }); }) });
  receive({ type: 'run', mode: 'selection' });
  await new Promise(r => setImmediate(r));
  closed = true; dispose(); release();
  await new Promise(r => setTimeout(r, 50));
  assert.deepStrictEqual([cancelled, errors], [true, []]);
});

test('selection is captured exactly', async () => {
  const lines = ['def f():', '    # تعليق ☕', '    return "a b"  ', 'other()'];
  const pos = (line, character) => ({ line, character });
  const offset = p => lines.slice(0, p.line).join('\n').length + (p.line ? 1 : 0) + p.character;
  const capture = async (start, end) => {
    const document = { getText: s => (s ? lines.join('\n').slice(offset(s.start), offset(s.end)) : lines.join('\n')),
      lineAt: n => ({ text: lines[n] }), languageId: 'python', uri: { scheme: 'untitled', path: '/a.py', toString: () => 'a' } };
    const selection = { start, end, isEmpty: offset(start) === offset(end) };
    const vscode = { window: { activeTextEditor: { document, selection, selections: [selection] }, showErrorMessage() {} } };
    delete require.cache[require.resolve('../out/selection')];
    const result = await withVscode(vscode, () => require('../out/selection')).captureSelection();
    return result && [result.code, result.startLine];
  };
  assert.deepStrictEqual(await capture(pos(1, 4), pos(1, 11)), ['    # تعليق', 2]);
  assert.deepStrictEqual(await capture(pos(2, 11), pos(2, 16)), ['"a b"', 3]);
  assert.deepStrictEqual(await capture(pos(1, 0), pos(3, 0)), ['    # تعليق ☕\n    return "a b"  ', 2]);
  assert.strictEqual(await capture(pos(2, 0), pos(2, 0)), undefined);
});

test('PNG saving: repeated writes, cancel and invalid data', async () => {
  const written = [];
  let answer = { fsPath: '/x.png' };
  const vscode = { Uri: { joinPath: () => ({}) }, window: { showSaveDialog: async () => answer, showInformationMessage() {} },
    workspace: { fs: { writeFile: async (_, bytes) => written.push(bytes.length) } } };
  delete require.cache[require.resolve('../out/exportPng')];
  const { savePng } = withVscode(vscode, () => require('../out/exportPng'));
  for (let i = 0; i < 12; i++) await savePng('data:image/png;base64,iVBORw0KGgo=', 'a.py');
  answer = undefined;
  await savePng('data:image/png;base64,iVBORw0KGgo=', 'a.py');
  assert.deepStrictEqual([written.length, written.every(n => n === 8)], [12, true]);
  await assert.rejects(savePng('data:,', 'a.py'), /could not be rendered/);
});

test('home folders with spaces, URIs and mounted drives are masked', () => {
  const cases = {
    'C:\\Users\\John Smith': '~', 'home: C:\\Users\\Mary Ann': 'home: ~', '/Users/Jane Doe': '~',
    'file:///home/bob/a.py': 'a.py', 'file:///C:/Users/bob/a%20b.py': 'a b.py', 'vscode-remote://wsl/home/bob/a': 'a',
    '/media/bob/usb/a': 'a', 'see https://x.com/home/page': 'see https://x.com/home/page',
  };
  for (const [input, expected] of Object.entries(cases)) {
    assert.strictEqual(S.maskPaths(input), expected, input);
    assert.strictEqual(S.hasPaths(input), input !== expected, input);
  }
  assert.strictEqual(S.maskPaths('cd /home/john smith now', ['john smith']), 'cd ~ now');
});
