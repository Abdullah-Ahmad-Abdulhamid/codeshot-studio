import { Part } from './runner';

/** Parses "1-40, 80, 90-95". Every line must come before the selection. */
export function parseRanges(text: string, selectionStart: number): [number, number][] | string {
  const ranges: [number, number][] = [];
  for (const piece of text.split(',')) {
    const match = piece.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) return 'Use line numbers and ranges, for example: 1-40, 80-95';
    const from = Number(match[1]), to = Number(match[2] ?? match[1]);
    if (from < 1 || to < from) return 'Each range must start at 1 or later and end after it starts.';
    if (to >= selectionStart) return `Context lines must come before the selection (line ${selectionStart}).`;
    ranges.push([from, to]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  return ranges.reduce<[number, number][]>((merged, r) => {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1] + 1) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
    return merged;
  }, []);
}

export const toParts = (documentText: string, ranges: [number, number][]): Part[] => {
  const lines = documentText.split(/\r?\n/);
  return ranges.map(([from, to]) => ({ line: from, code: lines.slice(from - 1, to).join('\n') }));
};

/** Lines worth a second look before running them again. Text matching only, nothing is executed. */
export function riskyLines(parts: Part[]): number[] {
  const risky = /\.fit(_transform)?\(|read_(csv|excel|sql|parquet)|load_dataset|\.to_(csv|sql|excel)|open\([^)]*['"][wa]|execute\(|remove\(|rmtree|unlink\(|requests\.|subprocess|input\(/;
  return parts.flatMap(p => p.code.split('\n').flatMap((l, i) => (risky.test(l) ? [p.line + i] : [])));
}

export const describeRanges = (ranges: [number, number][]) =>
  ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ');
