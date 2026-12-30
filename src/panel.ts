import * as vscode from 'vscode';
import { randomBytes } from 'crypto';
import { hostname, userInfo } from 'os';
import { Snippet } from './selection';
import { Session, Update } from './runner';
import { highlight } from './highlight';
import { savePng } from './exportPng';
import { webviewHtml } from './webviewHtml';

/** Running programs, so that they stop when the extension is deactivated. */
const running = new Set<Session>();
export const stopAll = () => running.forEach(s => s.cancel());

export interface Output {
  command: string; output: string; exitCode?: number; note: string;
  source: 'selection' | 'context' | 'cell' | 'full' | 'manual';
  cancelled?: boolean; contextLabel?: string; autorun?: boolean; view?: 'code' | 'terminal';
}
export interface Actions {
  run?: (mode: 'selection' | 'context', onUpdate: (u: Update) => void)
    => Promise<{ session: Session; result: Promise<Output> } | undefined>;
  cellOutput?: () => Output | undefined;
  fullOutput: () => Promise<Output | undefined>;
}

export async function openPreview(context: vscode.ExtensionContext, snippet: Snippet, result: Output, actions: Actions) {
  const code = await highlight(snippet.code, snippet.language);
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  const panel = vscode.window.createWebviewPanel('codeshot', `CodeShot: ${snippet.fileName}`,
    vscode.ViewColumn.Beside, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
  const web = panel.webview;
  const uri = (f: string) => web.asWebviewUri(vscode.Uri.joinPath(media, f));
  const nonce = randomBytes(16).toString('hex');
  const font = vscode.workspace.getConfiguration('editor').get<string>('fontFamily', 'monospace');

  const terminalFont = vscode.workspace.getConfiguration('terminal.integrated').get<string>('fontFamily', '');
  const privateNames = [userInfo().username, hostname()];

  let session: Session | undefined, busy = false;
  let closed = false;
  panel.onDidDispose(() => { closed = true; session?.cancel(); }); // never leave a process behind
  const post = async (message: unknown) => { if (!closed) await web.postMessage(message); };

  async function run(mode: 'selection' | 'context') {
    if (busy || !actions.run) return;
    busy = true;
    try {
      let timer: NodeJS.Timeout | undefined, latest: Update | undefined;
      // Batch updates so that noisy programs do not flood the webview.
      const flush = () => { timer = undefined; if (latest) void post({ type: 'live', mode, ...latest }); latest = undefined; };
      const started = await actions.run(mode, update => { latest = update; timer ??= setTimeout(flush, 50); });
      if (!started) return;
      // The preview may have been closed while the run was starting (approval dialog, slow start).
      if (closed) { started.session.cancel(); started.result.catch(() => {}); return; }
      session = started.session;
      running.add(session);
      void post({ type: 'live', mode, full: '', visible: '', waiting: false });
      try {
        const output = await started.result;
        clearTimeout(timer);
        await post({ type: 'output', ...output });
      } catch (error) {
        clearTimeout(timer);
        await post({ type: 'output', command: '', output: '', note: 'The program could not be started.', source: 'manual' });
        throw error;
      }
    } finally {
      if (session) running.delete(session);
      session = undefined; busy = false;
    }
  }

  web.onDidReceiveMessage(async msg => {
    try {
      if (msg.type === 'ready') {
        const { directory, documentText, documentUri, ...shared } = snippet; // paths and the rest of the file stay here
        await post({ ...shared, ...result, ...code, font, terminalFont, privateNames, canRun: !!actions.run, hasCell: !!actions.cellOutput, autorun: false });
        if (result.autorun) {
          result.autorun = false;
          await run(result.source as 'selection' | 'context');
        }
      } else if (msg.type === 'run') {
        await run(msg.mode);
      } else if (msg.type === 'stdin') {
        session?.send(String(msg.text));
      } else if (msg.type === 'eof') {
        session?.endInput();
      } else if (msg.type === 'cancel') {
        session?.cancel();
      } else if (msg.type === 'fullOutput' || msg.type === 'cellOutput') {
        const next = await (msg.type === 'cellOutput' ? actions.cellOutput?.() : actions.fullOutput());
        if (next) await post({ type: 'output', ...next });
      } else if (msg.type === 'clipboard') {
        const output = (await vscode.env.clipboard.readText()).replace(/\r\n/g, '\n');
        if (!output.trim()) vscode.window.showInformationMessage('CodeShot: the clipboard has no text.');
        else await post({ type: 'output', command: '', output, note: '', source: 'manual' });
      } else if (msg.type === 'export') {
        if (msg.leak) {
          const choice = await vscode.window.showWarningMessage(
            'CodeShot: the image contains a local file path.', { modal: true }, 'Save anyway');
          if (choice !== 'Save anyway') return;
        }
        await savePng(msg.data, snippet.fileName);
      }
    } catch (error) {
      vscode.window.showErrorMessage(`CodeShot: ${error instanceof Error ? error.message : error}`);
    }
  });

  web.html = webviewHtml(web.cspSource, nonce, f => uri(f).toString());
}
