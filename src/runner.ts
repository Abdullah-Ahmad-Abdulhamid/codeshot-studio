import { spawn, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { cleanOutput, MAX_CHARS } from './terminal/clean';

export interface Part { code: string; line: number; }
export interface RunRequest {
  language: string; fileName: string;
  selection: Part;
  /** Approved setup code, run first in the same process. Its output is not part of the capture. */
  context?: Part[];
}
export interface RunResult {
  output: string; exitCode: number | undefined;
  timedOut: boolean; cancelled: boolean; truncated: boolean; setupFailed: boolean;
}
export interface Update {
  /** Everything since the process started, and the part that belongs to the selection. */
  full: string; visible: string;
  /** Only known for Python. */
  waiting: boolean;
}
export interface RunOptions {
  cwd: string; timeoutMs: number;
  interpreters?: Record<string, string>;
  onUpdate?: (update: Update) => void;
}
export interface Session {
  send(text: string): void;
  endInput(): void;
  cancel(): void;
  done: Promise<RunResult>;
}

const WAIT = '\x1b]CS;wait\x07';
const START = '\x1b]CS;start\x07';

/** Removes the indentation shared by all lines, so an indented selection can run on its own. */
export function dedent(code: string): string {
  const lines = code.split('\n');
  const indents = lines.filter(l => l.trim()).map(l => l.match(/^[ \t]*/)![0]);
  let common = indents[0] ?? '';
  for (const indent of indents) while (!indent.startsWith(common)) common = common.slice(0, -1);
  return lines.map(l => (l.startsWith(common) ? l.slice(common.length) : l.trimStart())).join('\n');
}

/* Reads the job from a temporary file (deleted at once), so stdin stays free for the program.
   Keeps original line numbers in tracebacks and reports when the program is reading input. */
const PYTHON = `
def _codeshot():
    import sys, json, os, types, builtins, linecache, traceback
    path = sys.argv.pop(1)
    with open(path, encoding='utf-8') as handle:
        job = json.load(handle)
    os.remove(path)
    def mark(name):
        sys.stdout.flush()
        sys.__stdout__.write('\\x1b]CS;' + name + '\\x07')
        sys.__stdout__.flush()
    class Stdin:
        def __init__(self, real): self.real = real
        def readline(self, *args):
            mark('wait'); return self.real.readline(*args)
        def read(self, *args):
            mark('wait'); return self.real.read(*args)
        def __iter__(self): return iter(self.readline, '')
        def __getattr__(self, name): return getattr(self.real, name)
    sys.stdin = Stdin(sys.stdin)
    module = types.ModuleType('__main__')
    module.__file__ = os.path.join(os.getcwd(), job['name'])
    module.__builtins__ = builtins
    sys.modules['__main__'] = module
    lines = []
    for part in job['parts']:
        code = part['code'].split('\\n')
        lines += [''] * (part['line'] - 1 + len(code) - len(lines))
        lines[part['line'] - 1:part['line'] - 1 + len(code)] = code
    linecache.cache[job['name']] = (len(lines), None, [l + '\\n' for l in lines], job['name'])
    try:
        for index, part in enumerate(job['parts']):
            if index == len(job['parts']) - 1 and index:
                sys.stderr.flush(); mark('start')
            source = '\\n' * (part['line'] - 1) + part['code']
            exec(compile(source, job['name'], 'exec'), module.__dict__)
    except SystemExit:
        raise
    except BaseException as error:
        sys.stdout.flush()
        traceback.print_exception(type(error), error, error.__traceback__.tb_next)
        sys.exit(1)
_codeshot()
`;

const MARKERS: Record<string, string> = {
  javascript: "process.stdout.write('\\x1b]CS;start\\x07');",
  shellscript: "printf '\\033]CS;start\\007'",
  ruby: '$stdout.write("\\e]CS;start\\a"); $stdout.flush',
  powershell: '[Console]::Out.Write("$([char]27)]CS;start$([char]7)")',
};

export const supportsRun = (language: string) => language === 'python' || language in MARKERS;

/** Command line for a request. Python gets its code in a temporary folder, returned for cleanup. */
export function planRun(request: RunRequest, custom: Record<string, string> = {}, platform = process.platform) {
  const { language } = request;
  if (!supportsRun(language)) return undefined;
  const windows = platform === 'win32';
  const parts = [...(request.context ?? []), request.selection].map(p => ({ line: p.line, code: dedent(p.code) }));

  if (language === 'python') {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'codeshot-'));
    const job = path.join(folder, 'job.json');
    fs.writeFileSync(job, JSON.stringify({ name: request.fileName, parts }), { mode: 0o600 });
    return { command: custom.python || (windows ? 'python' : 'python3'), args: ['-u', '-c', PYTHON, job], folder };
  }

  const codes = parts.map(p => p.code);
  if (codes.length > 1) codes.splice(codes.length - 1, 0, MARKERS[language]);
  const source = codes.join('\n');
  const folder = undefined;
  if (language === 'javascript') {
    const esm = /^\s*(import[\s{*]|export\s)/m.test(source);
    return { command: custom.javascript || 'node', args: [...(esm ? ['--input-type=module'] : []), '-e', source], folder };
  }
  if (language === 'shellscript') return { command: custom.shellscript || 'bash', args: ['-c', source], folder };
  if (language === 'ruby') return { command: custom.ruby || 'ruby', args: ['-e', `$stdout.sync = true\n${source}`], folder };
  return {
    command: custom.powershell || (windows ? 'powershell' : 'pwsh'),
    args: ['-NoProfile', '-OutputFormat', 'Text', '-EncodedCommand',
      Buffer.from(`$ProgressPreference='SilentlyContinue'\n${source}`, 'utf16le').toString('base64')],
    folder,
  };
}

/** The name in an error, if the file defines it before the selection. A plain typo returns nothing. */
export function missingFromContext(output: string, earlier: string): string | undefined {
  const name = output.match(/(?:NameError: name '|ReferenceError: )([A-Za-z_]\w*)/)?.[1];
  if (!name) return;
  const defined = new RegExp(
    `^[ \\t]*(?:(?:async\\s+)?(?:def|class|function)\\s+${name}\\b|(?:const|let|var)\\s+${name}\\b` +
    `|(?:[\\w ]+,\\s*)*${name}(?:\\s*,\\s*\\w+)*\\s*(?::[^=\\n]+)?=(?!=)|(?:from\\s+\\S+\\s+)?import\\s+[^\\n]*\\b${name}\\b` +
    `|for\\s+${name}\\s+in\\b|with\\s[^\\n]*\\bas\\s+${name}\\b)`, 'm');
  return defined.test(earlier) ? name : undefined;
}

/** Runs the selection (after any approved context) in a new process that accepts input. */
export function startRun(request: RunRequest, options: RunOptions): Session {
  const plan = planRun(request, options.interpreters);
  if (!plan) throw new Error(`Running a selection is not supported for "${request.language}".`);
  const cleanup = () => { if (plan.folder) fs.rmSync(plan.folder, { recursive: true, force: true }); };
  const posix = process.platform !== 'win32';
  let child: ReturnType<typeof spawn>;
  try {
    child = spawn(plan.command, plan.args, {
      cwd: options.cwd, detached: posix, windowsHide: true,
      env: { ...process.env, FORCE_COLOR: undefined, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', NO_COLOR: '1' },
    });
  } catch (error) { cleanup(); throw error; }

  let raw = '', start = 0, waiting = false, truncated = false, timedOut = false, cancelled = false, closed = false, started = false;
  let timer: NodeJS.Timeout | undefined;
  const kill = () => {
    if (!child.pid || closed) return;
    if (posix) { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } }
    else spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    child.stdout?.destroy(); child.stderr?.destroy();
  };
  // The limit does not count time spent waiting for the user, and restarts after each input.
  const arm = () => { clearTimeout(timer); timer = setTimeout(() => { timedOut = true; kill(); }, options.timeoutMs); };
  const update = () => options.onUpdate?.({ full: cleanOutput(raw), visible: cleanOutput(raw.slice(start)), waiting });
  const collect = (chunk: string) => {
    raw += chunk;
    if (raw.includes(WAIT)) { raw = raw.split(WAIT).join(''); waiting = true; clearTimeout(timer); }
    const at = raw.indexOf(START);
    if (at >= 0) { raw = raw.slice(0, at) + raw.slice(at + START.length); start = at; started = true; }
    if (raw.length > MAX_CHARS) {
      const cut = raw.length - MAX_CHARS;
      raw = raw.slice(cut); start = Math.max(0, start - cut); truncated = true;
    }
    update();
  };

  const done = new Promise<RunResult>((resolve, reject) => {
    child.stdout!.setEncoding('utf8').on('data', collect);
    child.stderr!.setEncoding('utf8').on('data', collect);
    child.on('error', (error: NodeJS.ErrnoException) => {
      closed = true; clearTimeout(timer); cleanup();
      reject(error.code === 'ENOENT'
        ? new Error(`"${plan.command}" was not found. Install it or set "codeshot.interpreters" in your user settings.`)
        : error);
    });
    child.on('close', status => {
      closed = true; clearTimeout(timer); cleanup();
      const setupFailed = !!request.context?.length && !started && status !== 0;
      resolve({ output: cleanOutput(raw.slice(start)), exitCode: status ?? undefined, timedOut, cancelled, truncated, setupFailed });
    });
  });
  child.stdin!.on('error', () => { /* the process closed its input */ });
  arm();

  return {
    done,
    send(text) {
      if (closed || child.stdin!.writableEnded) return;
      // Echo what was typed, as a terminal would.
      raw += `${text}\n`; waiting = false; arm(); update();
      child.stdin!.write(`${text}\n`);
    },
    endInput() { if (!closed) { waiting = false; arm(); child.stdin!.end(); } },
    cancel() { if (!closed) { cancelled = true; kill(); } },
  };
}
