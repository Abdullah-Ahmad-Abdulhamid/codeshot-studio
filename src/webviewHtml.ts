/** Markup of the preview panel. Behaviour is in media/main.js. */
export function webviewHtml(cspSource: string, nonce: string, uri: (file: string) => string): string {
  const toggle = (id: string, label: string) =>
    `<label class="toggle"><span>${label}</span><input type="checkbox" role="switch" id="${id}" checked></label>`;
  const slider = (id: string, label: string, min: number, max: number, value: number) =>
    `<div class="field"><div class="head"><label for="${id}">${label}</label><output for="${id}">${value} px</output></div>
      <input type="range" id="${id}" min="${min}" max="${max}" value="${value}"></div>`;
  const tabs = ['Appearance', 'Code', 'Output', 'Export'].map((name, i) =>
    `<button type="button" role="tab" id="tab-${name}" aria-controls="panel-${name}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${name}</button>`).join('');
  const panel = (name: string, body: string, hidden = true) =>
    `<section role="tabpanel" id="panel-${name}" aria-labelledby="tab-${name}" ${hidden ? 'hidden' : ''}>${body}</section>`;

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${uri('style.css')}"></head><body>
<aside>
  <header><h1>CodeShot <b>Studio</b></h1></header>
  <div class="segmented" role="radiogroup" aria-label="Capture mode">
    <label><input type="radio" name="capture" value="code"><span>Code Only</span></label>
    <label><input type="radio" name="capture" value="terminal"><span>Terminal Only</span></label>
    <label><input type="radio" name="capture" value="both" checked><span>Code + Terminal</span></label></div>
  <nav role="tablist" aria-label="Settings">${tabs}</nav>
  <div class="panels">
  ${panel('Appearance', `<div class="field"><label for="theme">Background</label><select id="theme">
      <option value="midnight">Midnight</option><option value="ocean">Ocean</option><option value="graphite">Graphite</option>
      <option value="plum">Plum</option><option value="transparent">Transparent</option></select></div>
    ${slider('padding', 'Padding', 16, 96, 48)}${slider('radius', 'Border radius', 0, 32, 14)}
    <p id="cropHint" class="hint" hidden>Transparent images are cropped to the card, so padding does not apply.</p>
    ${toggle('shadow', 'Card shadow')}${toggle('lights', 'Window controls')}${toggle('filename', 'Filename')}${toggle('bars', 'Section labels')}`, false)}
  ${panel('Code', `${slider('codeSize', 'Code font size', 10, 28, 16)}${toggle('numbers', 'Line numbers')}`)}
  ${panel('Output', `<div class="field"><label for="mode">Execution mode</label><select id="mode">
      <option value="selection">Selection Only</option><option value="context">Run With Context</option>
      <option value="existing">Capture Existing Output</option></select>
      <p id="modeHint" class="hint"></p>
      <div id="runActions" class="actions"><button type="button" id="run">Run</button></div>
      <div id="existingActions" class="actions" hidden><button type="button" id="cellOutput">Use cell output</button>
        <button type="button" id="fullOutput">Use terminal output</button><button type="button" id="clipboard">Paste clipboard</button></div>
      <p id="source" class="hint"></p></div>
    <div class="field"><label for="output">Terminal output</label>
      <textarea id="output" rows="9" spellcheck="false" placeholder="Paste the program output here"></textarea>
      <div class="actions"><button type="button" id="keep">Keep highlighted lines</button><button type="button" id="restore">Restore captured</button></div></div>
    <div class="field"><label for="command">Command</label><input type="text" id="command" placeholder="python main.py"></div>
    ${slider('outSize', 'Output font size', 10, 28, 14)}
    ${toggle('prompt', 'Command line')}${toggle('showStatus', 'Execution status')}${toggle('mask', 'Hide private paths')}`)}
  ${panel('Export', `<div class="field"><label for="preset">Image size</label><select id="preset">
      <option value="auto">Fit to content (2×)</option><option value="1080x1350">LinkedIn 1080 × 1350</option>
      <option value="1920x1080">Landscape 1920 × 1080</option><option value="custom">Custom</option></select></div>
    <div id="custom" class="pair" hidden>
      <div class="field"><label for="width">Width</label><input type="number" id="width" value="1200" min="320" max="4096"></div>
      <div class="field"><label for="height">Height</label><input type="number" id="height" value="1200" min="320" max="4096"></div>
    </div>
    <div id="tightRow" hidden><label class="toggle"><span>Tight crop</span><input type="checkbox" role="switch" id="tight"></label></div>`)}
  </div>
  <div id="io" hidden><div class="head"><strong>PROGRAM INPUT</strong><span id="state" role="status"></span></div>
    <pre id="ask" aria-live="polite"></pre>
    <div class="send"><input type="text" id="stdin" dir="auto" autocomplete="off" aria-label="Program input"><button type="button" id="send">Send</button></div>
    <div class="actions"><button type="button" id="eof" title="Close standard input">End input</button><button type="button" id="cancel">Cancel Execution</button></div></div>
  <footer><p id="runState" class="hint">READY</p><p id="status" role="status"></p><button type="button" id="save" disabled>Save PNG</button></footer>
</aside>
<main><div class="toolbar"><span>Preview</span><span id="dims"></span></div>
  <div class="stage"><canvas id="card" aria-label="Screenshot preview"></canvas></div></main>
${['sanitize.js', 'output.js', 'card.js', 'main.js'].map(f => `<script nonce="${nonce}" src="${uri(f)}"></script>`).join('')}</body></html>`;
}
