// A minimal stand-in for the "vscode" module.
const Module = require('module');
function withVscode(vscode, load) {
  const original = Module._load;
  Module._load = (request, ...rest) => (request === 'vscode' ? vscode : original(request, ...rest));
  try { return load(); } finally { Module._load = original; }
}
module.exports = { withVscode };
