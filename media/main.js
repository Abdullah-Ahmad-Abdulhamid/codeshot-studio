const vscode = acquireVsCodeApi();
const $ = id => document.getElementById(id);
const canvas = $('card');
const MAX_OUTPUT_LINES = 150;
let data, leak = false, captured = '', running = false;

function render() {
  const command = Sanitize.sanitizeCommand($('command').value, data.privateNames);
  let raw = Sanitize.stripPrompts($('output').value).replace(/\n+$/, '');
  if ($('mask').checked) raw = Sanitize.maskIdentity(Sanitize.maskPaths(raw, data.privateNames), data.privateNames);
  const hasOutput = raw.trim().length > 0;
  const origin = Output.describe(data.source, $('output').value, captured);
  // A verified run that printed nothing is shown as such; nothing is invented.
  const silent = !hasOutput && data.source !== 'manual' && origin.verified && data.exitCode !== undefined;
  const captureMode = document.querySelector('input[name=capture]:checked').value;
  const showCode = captureMode !== 'terminal', showOutput = captureMode !== 'code';
  // Only what will be exported can leak.
  leak = (showOutput && Sanitize.hasPaths(raw)) || (showCode && Sanitize.hasPaths(data.code));

  let lines = raw.split('\n');
  const omitted = Math.max(0, lines.length - MAX_OUTPUT_LINES);
  if (omitted) lines = [`… ${omitted} earlier lines omitted`, ...lines.slice(omitted)];
  const output = lines.map(text => [{ text: silent ? '(no output)' : text, color: silent ? '#6b7a99' : '#d7e4dc' }]);
  if ($('prompt').checked && command) output.unshift([{ text: '$ ', color: '#7fd6a4' }, { text: command, color: '#ffffff' }]);

  const preset = $('preset').value;
  const clamp = id => Math.min(4096, Math.max(320, +$(id).value || 1200));
  const [width, height] = preset === 'custom' ? [clamp('width'), clamp('height')] : preset.split('x').map(Number);
  const on = id => $(id).checked;
  const result = renderCard(canvas, {
    title: Sanitize.baseName(data.fileName), language: data.language, code: data.lines,
    startLine: data.startLine, output,
    exitCode: origin.verified && !running ? data.exitCode : undefined, // edited output has no verified status
    cancelled: data.cancelled && origin.verified,
    sourceLabel: origin.chip,
  }, {
    mode: captureMode, preset, width, height, numbers: on('numbers'), filename: on('filename'), lights: on('lights'),
    status: on('showStatus'), bars: on('bars'), theme: $('theme').value,
    padding: +$('padding').value, radius: +$('radius').value,
    codeSize: +$('codeSize').value, outSize: +$('outSize').value,
    codeFont: data.font, outFont: data.terminalFont,
    shadow: on('shadow'), tight: on('tight'),
  });

  $('dims').textContent = `${result.width} × ${result.height} px`;
  document.querySelectorAll('output[for]').forEach(o => { o.textContent = `${$(o.htmlFor[0]).value} px`; });
  $('custom').hidden = preset !== 'custom';
  const transparent = $('theme').value === 'transparent';
  canvas.classList.toggle('transparent', transparent);
  $('cropHint').hidden = !result.crop;
  $('padding').disabled = result.crop && preset === 'auto';
  $('tightRow').hidden = !transparent || preset === 'auto';
  $('source').textContent = origin.text;
  const mode = $('mode').value;
  $('runActions').hidden = mode === 'existing';
  $('existingActions').hidden = mode !== 'existing';
  $('run').disabled = !data.canRun || running;
  $('cellOutput').hidden = !data.hasCell;
  $('modeHint').textContent = !data.canRun && mode !== 'existing' ? 'Running is not available for this language or in Restricted Mode.'
    : mode === 'selection' ? 'Runs in a fresh process. Earlier variables and imports are not available.'
    : mode === 'context' ? `Visible source starts at line ${data.startLine}. ${data.contextLabel ? `Approved context: lines ${data.contextLabel}.` : 'You review and approve the context before it runs.'}`
    : 'Uses output that already exists. Nothing is run.';
  $('runState').textContent = running ? 'RUNNING' : data.cancelled ? 'CANCELLED'
    : data.exitCode === undefined ? 'READY' : `${data.exitCode === 0 ? 'SUCCESS' : 'FAILED'} — EXIT CODE: ${data.exitCode}`;
  $('restore').disabled = $('output').value === captured;
  $('save').disabled = showOutput && (running || (!hasOutput && !silent));
  $('status').textContent = [
    !showOutput ? '' : hasOutput || silent ? data.note : 'Add terminal output to enable saving.',
    leak ? 'Warning: the code or output contains a local path. Turn on "Hide private paths" for output; code is never changed.' : '',
    showOutput && Sanitize.containsName(raw, data.privateNames.slice(0, 1)) ? 'Your user name appears in the output. Edit it if it should stay private.' : '',
    +$(showCode ? 'codeSize' : 'outSize').value * result.scale < 11 ? 'Text will be small at this size. Select less code or output.' : '',
  ].filter(Boolean).join(' ');
}

function load(result) {
  $('command').value = Sanitize.sanitizeCommand(result.command, data.privateNames);
  $('output').value = result.output;
  captured = $('output').value;
}

window.addEventListener('message', async event => {
  const message = event.data;
  if (message.type === 'live') {
    live(message);
    return;
  }
  if (message.type === 'output') {
    const { type, ...result } = message;
    running = false;
    $('io').hidden = true;
    data = { ...data, exitCode: undefined, cancelled: false, command: '', ...result };
  } else {
    data = message;
    data.code = data.lines.map(l => l.map(t => t.text).join('')).join('\n');
    // Without selected code only the terminal can be shown.
    document.querySelectorAll('input[name=capture]').forEach(radio => {
      radio.disabled = !data.code && radio.value !== 'terminal';
      radio.checked = radio.value === (data.code ? data.view || 'both' : 'terminal');
    });
  }
  if (data.source === 'context') $('mode').value = 'context';
  load(data);
  await document.fonts.ready;
  render();
});
document.querySelector('aside').addEventListener('input', () => data && render());

const tabs = [...document.querySelectorAll('[role=tab]')];
function select(tab) {
  tabs.forEach(t => {
    t.setAttribute('aria-selected', String(t === tab));
    t.tabIndex = t === tab ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = t !== tab;
  });
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => select(tab));
  tab.addEventListener('keydown', e => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = tabs[(i + step + tabs.length) % tabs.length];
    select(next); next.focus();
  });
});
/** Shows the real transcript of the running process and the input box. */
function live({ mode, full, visible, waiting }) {
  if (!running) { running = true; $('stdin').value = ''; }
  data = { ...data, source: mode, exitCode: undefined, cancelled: false, note: '' };
  $('mode').value = mode;
  load({ command: '', output: visible });
  $('io').hidden = false;
  $('state').textContent = waiting ? 'WAITING FOR INPUT' : 'RUNNING';
  $('ask').textContent = full.split('\n').slice(-4).join('\n') || 'No output yet.';
  if (waiting) $('stdin').focus();
  render();
}
function send() {
  if (!running) return;
  vscode.postMessage({ type: 'stdin', text: $('stdin').value });
  $('stdin').value = '';
  $('stdin').focus();
}
$('send').addEventListener('click', send);
$('stdin').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) send(); });
for (const id of ['eof', 'cancel']) $(id).addEventListener('click', () => vscode.postMessage({ type: id }));
$('run').addEventListener('click', () => vscode.postMessage({ type: 'run', mode: $('mode').value }));
for (const id of ['cellOutput', 'fullOutput', 'clipboard']) {
  $(id).addEventListener('click', () => vscode.postMessage({ type: id }));
}
$('keep').addEventListener('click', () => {
  const box = $('output');
  box.value = Output.keepLines(box.value, box.selectionStart, box.selectionEnd);
  render();
});
$('restore').addEventListener('click', () => { $('output').value = captured; render(); });
$('save').addEventListener('click', () => vscode.postMessage({ type: 'export', leak, data: canvas.toDataURL('image/png') }));
vscode.postMessage({ type: 'ready' });
