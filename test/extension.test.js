// Smoke test with a stubbed "vscode" module. It does not replace testing inside VS Code.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');
const path = require('path');
const { isFolderCommand } = require('../out/terminal/command');

test('folder names and paths are not commands', () => {
  const root = path.join(__dirname, '..');
  assert.ok(isFolderCommand('codeshot-studio', [], ['codeshot-studio']));
  assert.ok(isFolderCommand(`& "${root}"`, [], []));
  assert.ok(isFolderCommand('./media', [root], []));
  assert.ok(!isFolderCommand('python main.py', [root], ['codeshot-studio']));
  assert.ok(!isFolderCommand('test', [root], []));
});

test('capture command opens the panel with the selected code', async () => {
  const commands = {}, errors = [], sent = [];
  let onMessage, html = '';
  const event = () => ({ dispose() {} });
  const webview = {
    cspSource: 'x', asWebviewUri: u => u.path,
    onDidReceiveMessage: f => { onMessage = f; }, postMessage: async m => { sent.push(m); },
    set html(v) { html = v; },
  };
  const vscode = {
    StatusBarAlignment: { Right: 2 }, Disposable: { from: () => ({ dispose() {} }) },
    ViewColumn: { Beside: 2 },
    Uri: { joinPath: (b, ...p) => ({ path: [b.path, ...p].join('/') }) },
    commands: { registerCommand: (id, f) => { commands[id] = f; return { dispose() {} }; } },
    env: { clipboard: { readText: async () => '' } },
    workspace: { isTrusted: false, getConfiguration: () => ({ get: (_, d) => d }) },
    window: {
      onDidStartTerminalShellExecution: event, onDidEndTerminalShellExecution: event,
      createWebviewPanel: () => ({ webview, onDidDispose() {} }),
      createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }),
      onDidChangeTextEditorSelection: event, onDidChangeActiveTextEditor: event,
      showQuickPick: async items => items.find(i => i.action === 'manual'),
      showWarningMessage: async () => undefined, showErrorMessage: m => errors.push(m),
      activeTextEditor: {
        selection: { isEmpty: false, start: { line: 0, character: 0 } },
        document: {
          getText: () => 'print("hi")', lineAt: () => ({ text: 'print("hi")' }),
          languageId: 'python', uri: { path: '/w/main.py', fsPath: '/w/main.py', toString: () => 'file:///w/main.py' },
        },
      },
    },
  };
  const load = Module._load;
  Module._load = (request, ...rest) => (request === 'vscode' ? vscode : load(request, ...rest));
  const context = { subscriptions: [], extensionUri: { path: '/ext', fsPath: '/ext' } };
  require('../out/extension').activate(context);
  await commands['codeshot.capture']();
  await onMessage({ type: 'ready' });
  Module._load = load;
  assert.deepStrictEqual(errors, []);
  assert.match(html, /role="tablist"/);
  assert.strictEqual(sent[0].canRun, false); // Restricted Mode
  assert.ok(!('directory' in sent[0]) && !('documentText' in sent[0]) && !('documentUri' in sent[0]));
  assert.strictEqual(sent[0].code ?? sent[0].lines[0].map(t => t.text).join(''), 'print("hi")');
});

test('manifest menus point at registered commands and need a selection', () => {
  const { contributes } = require('../package.json');
  const source = require('fs').readFileSync(path.join(__dirname, '../out/extension.js'), 'utf8');
  for (const { command } of contributes.commands) assert.ok(source.includes(`'${command}'`), command);
  for (const entry of Object.values(contributes.menus).flat()) {
    assert.ok(contributes.commands.some(c => c.command === entry.command));
    assert.strictEqual(entry.when, 'editorHasSelection');
  }
});
