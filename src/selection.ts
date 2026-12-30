import * as path from 'path';
import * as vscode from 'vscode';

export interface Snippet { code: string; language: string; fileName: string; startLine: number; directory?: string;
  /** Host only, never sent to the webview: used for approved context and cell output. */
  documentText: string; documentUri: string; }

const MAX_LINES = 150;

/** Stands in when there is no selection and only the terminal is captured. */
export const terminalOnly = (): Snippet =>
  ({ code: '', language: 'plaintext', fileName: 'terminal', startLine: 1, documentText: '', documentUri: '' });

export async function captureSelection(): Promise<Snippet | undefined> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.selection.isEmpty) {
    vscode.window.showErrorMessage('CodeShot: select some code in an editor first.');
    return;
  }
  const { document, selection } = editor;
  const others = editor.selections?.filter(s => !s.isEmpty).length ?? 1;
  if (others > 1) vscode.window.showInformationMessage(`CodeShot: captured only the first of ${others} selections.`);
  let code = document.getText(selection);
  // Keep the first line's indentation when the selection starts just after it.
  const before = document.lineAt(selection.start.line).text.slice(0, selection.start.character);
  if (!before.trim()) code = before + code;
  code = code.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  if (!code.trim()) {
    vscode.window.showErrorMessage('CodeShot: the selection is only whitespace.');
    return;
  }
  const lines = code.split('\n');
  if (lines.length > MAX_LINES) {
    const keep = `Use first ${MAX_LINES} lines`;
    const choice = await vscode.window.showWarningMessage(
      `CodeShot: ${lines.length} lines selected. That is too large for a readable image.`, { modal: true }, keep);
    if (choice !== keep) return;
    code = lines.slice(0, MAX_LINES).join('\n');
  }
  return {
    code,
    language: document.languageId,
    fileName: document.uri.path.split('/').pop() ?? 'code',
    startLine: selection.start.line + 1,
    documentText: document.getText(),
    documentUri: document.uri.toString(),
    directory: document.uri.scheme === 'file' ? path.dirname(document.uri.fsPath) : undefined,
  };
}
