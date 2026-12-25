export const MAX_CHARS = 200_000;

/** Turns raw shell-integration data into plain text. */
export function cleanOutput(raw: string): string {
  const text = raw
    .replace(/\x1b\][\s\S]*?(\x07|\x1b\\)/g, '')            // OSC (titles, shell marks)
    .replace(/\x1b\[(\d*)C/g, (_, n) => ' '.repeat(Math.min(Number(n || 1), 500))) // cursor right
    .replace(/\x1b\[\d*(;\d*)?H/g, '\n')                    // cursor position (Windows ConPTY)
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')                // other CSI, incl. colors
    .replace(/\x1b[@-_]/g, '')
    .replace(/\r+\n/g, '\n');
  return text
    .split('\n')
    .map(line => {
      const frames = line.split('\r').filter(Boolean);      // progress bars: keep last frame
      let s = frames.pop() ?? '';
      while (/[^\b]\x08/.test(s)) s = s.replace(/[^\b]\x08/, '');
      return s.replace(/[\x00-\x08\x0b-\x1f]/g, '').trimEnd();
    })
    .join('\n')
    .replace(/^\n+|\n+$/g, '');
}
