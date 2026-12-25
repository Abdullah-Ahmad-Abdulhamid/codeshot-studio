/* Says honestly where the displayed output came from. */
(function (root) {
  /** True when current keeps some of the captured lines, unchanged and in order. */
  function isTrimmed(current, captured) {
    const source = captured.split('\n');
    let at = 0;
    return current.split('\n').every(line => {
      while (at < source.length && source[at] !== line) at++;
      return at++ < source.length;
    });
  }
  /** source: 'selection' | 'full' | 'manual' */
  function describe(source, current, captured) {
    const names = { selection: ['Selection run', 'Captured from running only the selected code'],
      context: ['With context', 'Captured from the selection, run after the approved context lines'],
      cell: ['Cell output', 'Saved output of the whole notebook cell; it was not re-run'],
      full: ['Full output', 'Full output of a command; it may include more than the selection'],
      manual: ['Manual', 'Entered manually'] };
    if (source === 'manual') return { chip: names.manual[0], text: names.manual[1], verified: false };
    if (current === captured) return { chip: names[source][0], text: names[source][1], verified: true };
    if (current.trim() && isTrimmed(current, captured)) {
      return { chip: 'Selected lines', text: 'Lines you chose from the captured output', verified: true };
    }
    return { chip: 'Edited', text: 'Edited by you after capture', verified: false };
  }
  /** Expands a textarea selection to whole lines. */
  function keepLines(text, start, end) {
    if (start === end) return text;
    const from = text.lastIndexOf('\n', start - 1) + 1;
    const last = text[end - 1] === '\n' ? end - 1 : end;
    const to = text.indexOf('\n', last);
    return text.slice(start === 0 ? 0 : from, to < 0 ? text.length : to);
  }
  const api = { isTrimmed, describe, keepLines };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Output = api;
})(this);
