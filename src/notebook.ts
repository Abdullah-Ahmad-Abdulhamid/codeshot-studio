import * as vscode from 'vscode';

const TEXT = /^(application\/vnd\.code\.notebook\.(stdout|stderr|error)|text\/plain)$/;

/** Text already saved in the notebook cell that owns this document. Nothing is re-run. */
export function cellOutput(documentUri: string): string | undefined {
  for (const notebook of vscode.workspace.notebookDocuments ?? []) {
    const cell = notebook.getCells().find(c => c.document.uri.toString() === documentUri);
    if (!cell) continue;
    const text = cell.outputs.map(output => {
      const item = output.items.find(i => TEXT.test(i.mime));
      if (!item) return '';
      const value = Buffer.from(item.data).toString('utf8');
      if (!item.mime.endsWith('.error')) return value;
      const error = JSON.parse(value);
      return error.stack || `${error.name}: ${error.message}`;
    }).filter(Boolean).map(v => v.replace(/\n$/, '')).join('\n');
    return text.replace(/\x1b\[[0-9;]*m/g, '') || undefined;
  }
}
