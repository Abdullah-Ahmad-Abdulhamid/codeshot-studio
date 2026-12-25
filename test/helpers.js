const { spawnSync } = require('child_process');
const os = require('os');
const { startRun } = require('../out/runner');

const windows = process.platform === 'win32';
const works = (command, args) => spawnSync(command, args, { timeout: 20000 }).status === 0;
const python = windows ? 'python' : 'python3';

/** Tests for a missing interpreter are reported as skipped, with the reason. */
const needs = {
  python: { skip: !works(python, ['--version']) && `${python} not found` },
  bash: { skip: !works('bash', ['-c', 'exit 0']) && 'bash not found' },
  powershell: { skip: !works(windows ? 'powershell' : 'pwsh', ['-NoProfile', '-Command', 'exit 0']) && 'PowerShell not found' },
  dataLibs: { skip: !works(python, ['-c', 'import pandas, numpy, sklearn']) && 'pandas, NumPy or scikit-learn not installed' },
};

/** Runs code. Python inputs are sent when the program asks, others after a short delay. */
function run(code, lang = 'python', ms = 20000, { inputs = [], context, line = 1 } = {}) {
  const queue = [...inputs];
  let session, waits = 0;
  session = startRun({ language: lang, fileName: 'p.py', selection: { code, line }, context },
    { cwd: os.tmpdir(), timeoutMs: ms, onUpdate: u => {
      if (u.waiting) { waits++; if (queue.length) { const next = queue.shift(); setImmediate(() => session.send(next)); } }
    } });
  if (lang !== 'python') setTimeout(() => queue.forEach(i => session.send(i)), 300);
  return session.done.then(r => ({ ...r, waits }));
}

module.exports = { needs, run };
