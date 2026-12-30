export interface Token { text: string; color: string; }

const ALIASES: Record<string, string> = {
  typescriptreact: 'tsx', javascriptreact: 'jsx', shellscript: 'bash',
  dockerfile: 'docker', plaintext: 'text',
};

// Only the one theme in use is bundled; every language grammar is kept.
let highlighter: Promise<any> | undefined;

async function create() {
  const { createHighlighterCore } = await import('shiki/core');
  const { createOnigurumaEngine } = await import('shiki/engine/oniguruma');
  return createHighlighterCore({
    themes: [import('shiki/themes/night-owl.mjs')], langs: [],
    engine: createOnigurumaEngine(import('shiki/wasm')),
  });
}

export async function highlight(code: string, languageId: string) {
  const { bundledLanguages } = await import('shiki/langs');
  const id = ALIASES[languageId] ?? languageId;
  const known = Object.prototype.hasOwnProperty.call(bundledLanguages, id);
  const instance = await (highlighter ??= create());
  if (known) await instance.loadLanguage((bundledLanguages as any)[id]);
  const { tokens } = instance.codeToTokens(code, { lang: known ? id : 'text', theme: 'night-owl' });
  return {
    language: known || id === 'text' ? id : `${languageId} (no highlighting)`,
    lines: (tokens as { content: string; color?: string }[][]).map(line =>
      line.map((t): Token => ({ text: t.content, color: t.color ?? '#d6deeb' }))),
  };
}
