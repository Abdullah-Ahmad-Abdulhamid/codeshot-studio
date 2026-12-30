// One CommonJS file: no dynamic import() at runtime (VS Code 1.93 rejects it) and no node_modules in the VSIX.
require('esbuild').build({
  entryPoints: ['src/extension.ts'], outfile: 'dist/extension.js',
  bundle: true, platform: 'node', format: 'cjs', target: 'node20',
  external: ['vscode'], minify: true, legalComments: 'none', logLevel: 'warning',
}).catch(() => process.exit(1));
