import * as vscode from 'vscode';

export async function savePng(dataUrl: string, baseName: string) {
  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix) || dataUrl.length === prefix.length) {
    throw new Error('The image could not be rendered. Try the automatic size or a smaller selection.');
  }
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
  const name = `${baseName.replace(/\.[^.]+$/, '') || 'codeshot'}.png`;
  const target = await vscode.window.showSaveDialog({
    defaultUri: folder ? vscode.Uri.joinPath(folder, name) : undefined,
    filters: { 'PNG image': ['png'] },
  });
  if (!target) return;
  await vscode.workspace.fs.writeFile(target, Buffer.from(dataUrl.slice(prefix.length), 'base64'));
  vscode.window.showInformationMessage(`CodeShot: saved ${target.fsPath}`);
}
