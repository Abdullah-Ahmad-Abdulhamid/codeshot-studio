import * as fs from 'fs';
import * as path from 'path';

/** True when a "command" is really just a folder (its name or its path), so it must not be run or shown. */
export function isFolderCommand(line: string, bases: string[], folderNames: string[]): boolean {
  const value = line.trim().replace(/^&\s*/, '').replace(/^(["'])(.*)\1$/, '$2').replace(/(?<=.)[\\/]+$/, '');
  if (!value) return false;
  if (folderNames.some(name => name.toLowerCase() === value.toLowerCase())) return true;
  if (!/[\\/]/.test(value)) return false; // a bare word may be a real program
  return ['', ...bases].some(base => {
    try {
      return fs.statSync(base ? path.resolve(base, value) : value).isDirectory();
    } catch {
      return false;
    }
  });
}
