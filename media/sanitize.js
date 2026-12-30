/* Removes local paths from anything shown in the image. Used by the webview and tests. */
(function (root) {
  const SEP = '[\\\\/]+';
  const DIR = '[^\\\\/:*?"<>|\\r\\n\']+';
  const END = '[^\\\\/:*?"<>|\\s\',;()\\[\\]]*';
  const WIN = `(?<![A-Za-z0-9])[A-Za-z]:${SEP}(?:${DIR}${SEP})*${END}`;
  const UNC = `(?<![\\w:\\\\])\\\\\\\\${DIR}${SEP}(?:${DIR}${SEP})*${END}`;
  const NIX = `(?<![\\w.:/\\\\-])(?:~|\\/(?:home|Users|root|tmp|var|usr|opt|etc|mnt|srv|private|Volumes|workspaces|media|[a-z](?=\\/Users)))\\/(?:${DIR}\\/)*${END}`;
  const ENV = `(?:%\\w+%|\\$env:\\w+|\\$HOME)${SEP}(?:${DIR}${SEP})*${END}`;
  const ANY = [WIN, UNC, NIX, ENV].join('|');
  const HOME = /^(?:(?:[A-Za-z]:|\/mnt\/[a-z]|\/[a-z])?[\\/]+(?:Users|home)[\\/]+[^\\/]+|~|\/root)[\\/]*$/i;

  const HOMES = `(?:(?<![A-Za-z0-9])[A-Za-z]:${SEP}|(?<![\\w.])\\/mnt\\/[a-z]\\/|(?<![\\w.:\\/\\\\-])\\/)(?:Users|home|media)${SEP}`;
  // A home folder with nothing after it. Further words count when capitalised or in a script without case.
  const BARE_HOME = `${HOMES}[^\\\\/:*?"<>|\\s,;()']+(?: [\\p{Lu}\\p{Lo}][^\\\\/:*?"<>|\\s,;()']*)*(?=$|["'\\r\\n,;:)\\]])`;
  const URI = `(?:file|vscode-remote|vscode-file):\\/\\/[^\\s"'<>)]+`;
  const escapeRe = n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const fromUri = uri => {
    let path = uri.replace(/^[a-z-]+:\/\/[^/]*/i, '');
    try { path = decodeURIComponent(path); } catch { /* keep as written */ }
    return /^\/(?:[A-Za-z]:\/)?(?:Users|home)\/[^/]+\/?$/i.test(path) ? '~' : baseName(path);
  };

  function baseName(path) {
    if (HOME.test(path)) return '~';
    return path.split(/[\\/]+/).filter(Boolean).pop() || '';
  }

  /** Replaces every absolute path in free text with its last part. names = [user, host]. */
  function maskPaths(text, [user] = []) {
    let out = text.replace(new RegExp(URI, 'g'), fromUri);
    // The real user name is known, so its home folder is masked however it is written.
    if (user) out = out.replace(new RegExp(`${HOMES}${escapeRe(user)}(?![\\w\\\\/-])`, 'giu'), '~');
    out = out.replace(new RegExp(BARE_HOME, 'gmu'), '~');
    return out
      .replace(new RegExp(`(["'])((?:${ANY})[^"'\\r\\n]*)\\1`, 'g'), (_, q, p) => q + baseName(p) + q)
      .replace(new RegExp(ANY, 'g'), baseName);
  }
  const hasPaths = text => new RegExp(`${ANY}|${URI}`).test(text) || new RegExp(BARE_HOME, 'mu').test(text);

  /** Drops shell prompts (they show user, machine and folder). Program output is untouched. */
  function stripPrompts(text) {
    return text.split('\n')
      .filter(l => !/^(\([^)]*\)\s*)?(PS\s+)?([A-Za-z]:\\[^>]*>|[\w.-]+@[\w.-]+[: ][^$#%]*[$#%](\s|$))/.test(l) && !/^(\([^)]*\)\s*)?PS\s+\S[^>]*>/.test(l))
      .join('\n');
  }

  /** Hides the machine name and user@host pairs. Bare user names are left alone: they may be real output. */
  function maskIdentity(text, [user, host] = []) {
    const esc = n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let out = text;
    if (host && host.length > 3) {
      out = out.replace(new RegExp(`(?<![\\w-])${esc(host)}(\\\\[\\w.-]+)?(?![\\w-])`, 'gi'), '<host>');
    }
    if (user) out = out.replace(new RegExp(`(?<![\\w.-])${esc(user)}@[\\w.-]+`, 'gi'), '<user>@<host>');
    return out;
  }

  const containsName = (text, names) => names.some(n => n && n.length > 2 &&
    new RegExp(`(^|[^A-Za-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z0-9])`, 'i').test(text));

  /** Returns a safe command to display, or '' if it cannot be made safe. */
  function sanitizeCommand(command, names = []) {
    const segments = command.trim().split(/\s*(?:&&|;|\r?\n)\s*/);
    const safe = [];
    for (let segment of segments) {
      segment = segment.replace(/^&\s*/, '');
      if (!segment || /^(cd|chdir|pushd|popd|set-location|sl)\b/i.test(segment)) continue;
      const tokens = segment.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
      const clean = tokens.map((token, i) => {
        const quoted = /^(["']).*\1$/.test(token);
        let value = quoted ? token.slice(1, -1) : token;
        const flag = (value.match(/^-[^=\\/]*=/) || [''])[0]; // keep "--out=" style prefixes
        value = value.slice(flag.length);
        if (!value.includes('://') && (new RegExp(`^(?:${ANY}|/[^/\\s]+/)`).test(value) || /(^|[\\/])(Users|home|AppData)[\\/]/i.test(value))) value = baseName(value);
        else value = maskPaths(value);
        value = flag + value;
        if (i === 0) value = value.replace(/\.exe$/i, '');
        return quoted && /\s/.test(value) ? token[0] + value + token[0] : value;
      });
      if (/^(source\s+|\.\s+)?activate(\.(ps1|bat))?$/i.test(clean.join(' '))) continue;
      safe.push(clean.join(' '));
    }
    const result = safe.join(' && ');
    return hasPaths(result) || containsName(result, names) ? '' : result;
  }

  const api = { maskIdentity, containsName, baseName, maskPaths, hasPaths, stripPrompts, sanitizeCommand };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Sanitize = api;
})(this);
