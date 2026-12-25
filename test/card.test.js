const test = require('node:test');
const assert = require('node:assert');
const { renderCard } = require('../media/card');

/** A recording stand-in for a canvas: enough to check what gets drawn and how large it is. */
function render(mode) {
  const drawn = [];
  const ctx = new Proxy({ measureText: s => ({ width: s.length * 8 }), fillText: s => drawn.push(s),
    createLinearGradient: () => ({ addColorStop() {} }) }, { get: (t, k) => (k in t ? t[k] : () => {}) });
  const line = text => [{ text, color: '#fff' }];
  const result = renderCard({ getContext: () => ctx }, { title: 'p.py', language: 'python', code: [line('CODE')], startLine: 358,
    output: [line('OUT')], exitCode: 0 }, { mode, preset: 'auto', numbers: true, filename: true, lights: true, status: true,
    bars: true, theme: 'midnight', padding: 48, radius: 14, codeSize: 16, outSize: 14, shadow: true });
  return { ...result, text: drawn.join('|') };
}

test('each capture mode draws only its sections and shrinks the card', () => {
  const [code, terminal, both] = ['code', 'terminal', 'both'].map(render);
  assert.match(code.text, /358\|CODE/);
  assert.doesNotMatch(code.text, /OUT|SUCCESS|Terminal/);
  assert.match(terminal.text, /OUTPUT[\s\S]*OUT[\s\S]*SUCCESS/);
  assert.doesNotMatch(terminal.text, /\|CODE\||358|SOURCE/);
  assert.match(both.text, /SOURCE CODE[\s\S]*OUTPUT/);
  assert.ok(code.height < both.height && terminal.height < both.height);
});
