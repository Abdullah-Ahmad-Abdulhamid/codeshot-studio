import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { captureSelection, Snippet, terminalOnly } from './selection';
import { Recorder, Run, outputOf } from './terminal/recorder';
import { openPreview, Output, stopAll } from './panel';
import { isFolderCommand } from './terminal/command';
import { missingFromContext, Part, Session, startRun, supportsRun, Update } from './runner';
import { describeRanges, parseRanges, riskyLines, toParts } from './context';
import { cellOutput } from './notebook';

let extensionFolder = 'codeshot-studio';

function isFolder(line: string): boolean {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const doc = vscode.window.activeTextEditor?.document.uri.fsPath;
  const bases = [...folders.map(f => f.uri.fsPath), ...(doc ? [path.dirname(doc)] : [])];
  return isFolderCommand(line, bases, ['codeshot-studio', extensionFolder, ...folders.map(f => f.name)]);
}

const canRun = (snippet: Snippet) => vscode.workspace.isTrusted && supportsRun(snippet.language);

export function activate(context: vscode.ExtensionContext) {
  extensionFolder = path.basename(context.extensionUri.fsPath);
  const recorder = new Recorder();

  const command = (id: string, choose: (snippet: Snippet) => Promise<Output | undefined>, needsCode = true) =>
    vscode.commands.registerCommand(id, async () => {
      try {
        const editor = vscode.window.activeTextEditor;
        const empty = !editor || editor.selection.isEmpty;
        const snippet = empty && !needsCode ? terminalOnly() : await captureSelection(); // snapshot before any prompt
        if (!snippet) return;
        const output = await choose(snippet);
        if (!output) return;
        await openPreview(context, snippet, output, {
          run: canRun(snippet) ? (mode, onUpdate) => startSelection(snippet, mode, onUpdate) : undefined,
          fullOutput: () => pickRecorded(recorder),
          cellOutput: cellOutput(snippet.documentUri) !== undefined ? () => fromCell(snippet) : undefined,
        });
      } catch (error) {
        vscode.window.showErrorMessage(`CodeShot: ${error instanceof Error ? error.message : error}`);
      }
    });

  context.subscriptions.push(recorder, { dispose: stopAll },
    command('codeshot.capture', snippet => pick(recorder, snippet), false),
    command('codeshot.run', () => runCommand(recorder), false),
    command('codeshot.runSelection', async snippet => request(snippet, 'selection')),
    cameraButton());
}

const manual = (note = 'Paste or type the output in the Output tab.'): Output =>
  ({ command: '', output: '', note, source: 'manual' });

/** A status bar camera: the editor context menu itself cannot show icons. */
function cameraButton(): vscode.Disposable {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  item.text = '$(device-camera) CodeShot';
  item.tooltip = 'CodeShot: Capture the selected code';
  item.command = 'codeshot.capture';
  const refresh = () => {
    const editor = vscode.window.activeTextEditor;
    if (editor && !editor.selection.isEmpty) item.show();
    else item.hide();
  };
  refresh();
  return vscode.Disposable.from(item,
    vscode.window.onDidChangeTextEditorSelection(refresh), vscode.window.onDidChangeActiveTextEditor(refresh));
}

/** Asks the panel to run. The run itself happens there, so input can be typed. */
async function request(snippet: Snippet, mode: 'selection' | 'context'): Promise<Output | undefined> {
  if (!vscode.workspace.isTrusted) {
    vscode.window.showWarningMessage('CodeShot: running code is disabled in Restricted Mode. Trust the workspace first.');
    return;
  }
  if (!supportsRun(snippet.language)) {
    const paste = 'Add output manually';
    const choice = await vscode.window.showWarningMessage(
      `CodeShot: "${snippet.language}" selections cannot be run here. Supported: Python, JavaScript, Bash, PowerShell, Ruby.`, paste);
    return choice === paste ? manual() : undefined;
  }
  return { command: '', output: '', note: '', source: mode, autorun: true };
}

/** Shows the setup code and asks before any of it runs. */
async function approveContext(snippet: Snippet): Promise<{ parts: Part[]; label: string } | undefined> {
  if (snippet.startLine < 2) {
    vscode.window.showInformationMessage('CodeShot: there are no lines before this selection to use as context.');
    return;
  }
  const answer = await vscode.window.showInputBox({
    title: `Which lines must run before line ${snippet.startLine}?`, ignoreFocusOut: true,
    prompt: 'Only these lines and your selection will run. Leave out slow or destructive code. Example: 1-40, 80-95',
    value: `1-${snippet.startLine - 1}`,
    validateInput: text => { const r = parseRanges(text, snippet.startLine); return typeof r === 'string' ? r : undefined; },
  });
  if (answer === undefined) return;
  const ranges = parseRanges(answer, snippet.startLine);
  if (typeof ranges === 'string') return;
  const parts = toParts(snippet.documentText, ranges);
  const label = describeRanges(ranges);
  const risky = riskyLines(parts);
  const detail = `Lines ${label} of ${snippet.fileName} will run again in a new process, then your selection.` +
    (risky.length ? `\n\nCheck these lines (they may load data, train, write files or read input): ${risky.slice(0, 12).join(', ')}` : '');
  let choice: string | undefined = await vscode.window.showWarningMessage('CodeShot: run this context?', { modal: true, detail }, 'Run', 'Review code');
  if (choice === 'Review code') {
    const content = parts.map(p => p.code.split('\n').map((l, i) => `${String(p.line + i).padStart(5)}  ${l}`).join('\n')).join('\n  ...\n');
    const document = await vscode.workspace.openTextDocument({ content, language: snippet.language });
    await vscode.window.showTextDocument(document, { preview: true, viewColumn: vscode.ViewColumn.One });
    choice = await vscode.window.showWarningMessage(`CodeShot: run lines ${label}, then the selection?`, 'Run', 'Cancel');
  }
  return choice === 'Run' ? { parts, label } : undefined;
}

/** Starts a run after an explicit user action. Returns nothing if the user declines. */
async function startSelection(snippet: Snippet, mode: 'selection' | 'context', onUpdate: (u: Update) => void) {
  if (!vscode.workspace.isTrusted) return;
  const context = mode === 'context' ? await approveContext(snippet) : undefined;
  if (mode === 'context' && !context) return;
  const config = vscode.workspace.getConfiguration('codeshot');
  const seconds = config.get<number>('runTimeoutSeconds', 120);
  const session: Session = startRun({
    language: snippet.language, fileName: snippet.fileName,
    selection: { code: snippet.code, line: snippet.startLine }, context: context?.parts,
  }, {
    cwd: snippet.directory ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? os.tmpdir(),
    timeoutMs: seconds * 1000,
    interpreters: config.get<Record<string, string>>('interpreters', {}),
    onUpdate,
  });
  const result = session.done.then(r => {
    const earlier = snippet.documentText.split(/\r?\n/).slice(0, snippet.startLine - 1).join('\n');
    const missing = r.exitCode && !r.cancelled && mode === 'selection' ? missingFromContext(r.output, earlier) : undefined;
    const notes = [
      r.cancelled ? 'Execution cancelled; the output is partial.' : '',
      r.timedOut ? `Stopped after ${seconds} seconds; the output is partial.` : '',
      r.truncated ? 'Output was very large; only the end was kept.' : '',
      r.setupFailed ? 'The context lines failed, so the selection did not run.' : '',
      missing ? `"${missing}" is defined earlier in the file but outside the selection. Try Run With Context or Capture Existing Output.` : '',
      !r.output && !r.cancelled && r.exitCode === 0 ? 'The selection produced no output.' : '',
    ];
    const output: Output = {
      command: '', output: r.output, note: notes.filter(Boolean).join(' '), source: mode,
      exitCode: r.cancelled || r.timedOut ? undefined : r.exitCode, cancelled: r.cancelled,
      contextLabel: context?.label,
    };
    return output;
  });
  return { session, result };
}

function fromCell(snippet: Snippet): Output | undefined {
  const output = cellOutput(snippet.documentUri);
  if (output === undefined) {
    vscode.window.showInformationMessage('CodeShot: this notebook cell has no text output. Run the cell first.');
    return;
  }
  return { command: '', output, note: 'Saved output of the whole cell. It may be from an earlier run.', source: 'cell' };
}

type Item = vscode.QuickPickItem & { run?: Run; action?: 'code' | 'selection' | 'context' | 'cell' | 'command' | 'manual' };

const recorded = (recorder: Recorder): Item[] => recorder.runs.filter(run => !isFolder(run.command)).map(run => ({
  label: `$(terminal) Full output: ${run.command || '(command text unavailable)'}`,
  description: `${run.terminal} · ${run.time.toLocaleTimeString()} · ${run.finished ? `exit ${run.exitCode ?? '?'}` : 'still running'}`,
  detail: outputOf(run).split('\n').slice(-1)[0] || '(no output)',
  run,
}));

async function pick(recorder: Recorder, snippet: Snippet): Promise<Output | undefined> {
  const items: Item[] = [
    ...(snippet.code ? [{ label: '$(code) Code Only', detail: 'No output needed; nothing is run', action: 'code' as const }] : []),
    ...(canRun(snippet) ? [
      { label: '$(play) Selection Only', detail: 'Fresh process: earlier variables and imports are not available', action: 'selection' as const },
      { label: '$(run-all) Run With Context', detail: 'Choose and approve earlier lines to run first', action: 'context' as const },
    ] : []),
    ...(cellOutput(snippet.documentUri) !== undefined
      ? [{ label: '$(notebook) Use saved cell output', detail: 'Nothing is run again', action: 'cell' as const }] : []),
    ...recorded(recorder),
    ...(vscode.workspace.isTrusted
      ? [{ label: '$(run) Run a command and use its full output', action: 'command' as const }] : []),
    { label: '$(edit) Add output manually', action: 'manual' },
  ];
  const chosen = await vscode.window.showQuickPick(items, {
    title: snippet.code ? 'Which output belongs to the selected code?' : 'No code selected: which terminal output?',
    placeHolder: 'Choose an output source',
  });
  if (!chosen) return;
  if (chosen.action === 'code') return { ...manual(''), view: 'code' };
  if (chosen.action === 'selection' || chosen.action === 'context') return request(snippet, chosen.action);
  if (chosen.action === 'cell') return fromCell(snippet);
  if (chosen.action === 'command') return runCommand(recorder);
  return chosen.run ? toOutput(chosen.run) : manual();
}

async function pickRecorded(recorder: Recorder): Promise<Output | undefined> {
  const items = recorded(recorder);
  if (!items.length) {
    vscode.window.showInformationMessage('CodeShot: no terminal command has been recorded yet (needs Shell Integration).');
    return;
  }
  const chosen = await vscode.window.showQuickPick(items, { title: 'Use the full output of which command?' });
  return chosen?.run ? toOutput(chosen.run) : undefined;
}

async function toOutput(run: Run): Promise<Output | undefined> {
  // Some shells echo the command as the first output line.
  const lines = outputOf(run).split('\n');
  if (run.command && lines[0]?.trim() === run.command.trim()) lines.shift();
  const output = lines.join('\n');
  if (!output) {
    const paste = 'Paste manually';
    const choice = await vscode.window.showWarningMessage(run.exitCode
      ? `CodeShot: the command failed (exit ${run.exitCode}) and no output was captured.`
      : 'CodeShot: the command produced no captured output.', paste);
    return choice === paste ? { ...manual(), command: run.command } : undefined;
  }
  const notes = [
    run.truncated ? 'Output was very large; only the end was kept.' : '',
    run.finished ? '' : 'The command was still running; this output is partial.',
  ];
  return { command: run.command, output, exitCode: run.exitCode, note: notes.join(' ').trim(), source: 'full' };
}

function waitForIntegration(terminal: vscode.Terminal): Promise<vscode.TerminalShellIntegration | undefined> {
  if (terminal.shellIntegration) return Promise.resolve(terminal.shellIntegration);
  return new Promise(resolve => {
    const done = (value?: vscode.TerminalShellIntegration) => { sub.dispose(); clearTimeout(timer); resolve(value); };
    const sub = vscode.window.onDidChangeTerminalShellIntegration(e => {
      if (e.terminal === terminal) done(e.shellIntegration);
    });
    const timer = setTimeout(() => done(), 4000);
  });
}

async function runCommand(recorder: Recorder): Promise<Output | undefined> {
  if (!vscode.workspace.isTrusted) {
    vscode.window.showWarningMessage('CodeShot: running commands is disabled in Restricted Mode.');
    return;
  }
  const commandLine = await vscode.window.showInputBox({
    title: 'Command to run for the selected code', placeHolder: 'dotnet run',
    value: recorder.runs.find(r => r.exitCode === 0 && !isFolder(r.command))?.command, ignoreFocusOut: true,
    prompt: 'Example: python main.py, node app.js, dotnet run',
    validateInput: text => isFolder(text) ? 'That is a folder, not a command. Enter a command such as "python main.py".' : undefined,
  });
  if (!commandLine?.trim()) return;
  const terminal = vscode.window.activeTerminal ?? vscode.window.createTerminal('CodeShot');
  terminal.show();
  const integration = await waitForIntegration(terminal);
  if (!integration) {
    const paste = 'Paste output manually';
    const choice = await vscode.window.showWarningMessage(
      'CodeShot: Shell Integration is unavailable in this terminal. Run the command yourself, copy the output, then paste it.', paste);
    return choice === paste ? { ...manual(), command: commandLine } : undefined;
  }
  if (recorder.runs.some(r => !r.finished && r.terminal === terminal.name)) {
    vscode.window.showWarningMessage('CodeShot: this terminal is busy. Stop the running command or open a new terminal.');
    return;
  }
  const run = recorder.track(integration.executeCommand(commandLine), terminal);
  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: `Running ${commandLine}. Cancel to use the output so far.`, cancellable: true },
    (_, token) => Promise.race([run.done, new Promise<void>(r => token.onCancellationRequested(() => r()))]));
  return toOutput(run);
}
