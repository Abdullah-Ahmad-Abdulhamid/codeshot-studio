import * as vscode from 'vscode';
import { cleanOutput, MAX_CHARS } from './clean';

export interface Run {
  command: string;
  terminal: string;
  time: Date;
  raw: string;
  truncated: boolean;
  exitCode?: number;
  finished: boolean;
  done: Promise<void>;
  end: () => void;
}

export const outputOf = (r: Run) => cleanOutput(r.raw);

/** Keeps the last 20 executions in memory. Nothing is written to disk. */
export class Recorder implements vscode.Disposable {
  readonly runs: Run[] = [];
  private readonly map = new WeakMap<vscode.TerminalShellExecution, Run>();
  private readonly subs: vscode.Disposable[];

  constructor() {
    this.subs = [
      vscode.window.onDidStartTerminalShellExecution(e => this.track(e.execution, e.terminal)),
      vscode.window.onDidEndTerminalShellExecution(e => {
        const run = this.map.get(e.execution);
        if (run) { run.exitCode = e.exitCode; run.end(); }
      }),
    ];
  }

  track(execution: vscode.TerminalShellExecution, terminal: vscode.Terminal): Run {
    const existing = this.map.get(execution);
    if (existing) return existing;

    let end = () => {};
    const ended = new Promise<void>(resolve => (end = resolve));
    const run: Run = {
      command: execution.commandLine.value, terminal: terminal.name, time: new Date(),
      raw: '', truncated: false, finished: false, done: Promise.resolve(), end,
    };
    const stream = execution.read(); // must be called as early as possible
    run.done = (async () => {
      try {
        for await (const chunk of stream) {
          run.raw += chunk;
          if (run.raw.length > MAX_CHARS) {
            run.raw = run.raw.slice(-MAX_CHARS);
            run.truncated = true;
          }
        }
        // The exit code arrives in a separate event; do not wait forever for it.
        await Promise.race([ended, new Promise(r => setTimeout(r, 2000))]);
      } finally {
        run.finished = true;
      }
    })();
    this.map.set(execution, run);
    this.runs.unshift(run);
    this.runs.length = Math.min(this.runs.length, 20);
    return run;
  }

  dispose() { this.subs.forEach(s => s.dispose()); }
}
