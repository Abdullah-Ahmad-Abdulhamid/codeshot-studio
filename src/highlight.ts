export interface Token { text: string; color: string; }

const ALIASES: Record<string, string> = {
  typescriptreact: 'tsx', javascriptreact: 'jsx', shellscript: 'bash',
  dockerfile: 'docker', plaintext: 'text',
};

export async function highlight(code: string, languageId: string) {
  const { codeToTokens, bundledLanguages } = await import('shiki');
  const id = ALIASES[languageId] ?? languageId;
  const supported = id === 'text' || id in bundledLanguages;
  const { tokens } = await codeToTokens(code, {
    lang: (supported ? id : 'text') as any,
    theme: 'night-owl',
  });
  return {
    language: supported ? id : `${languageId} (no highlighting)`,
    lines: tokens.map(line => line.map((t): Token => ({ text: t.content, color: t.color ?? '#d6deeb' }))),
  };
}
