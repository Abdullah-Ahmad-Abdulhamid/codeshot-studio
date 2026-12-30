# CodeShot Studio

A VS Code extension that turns selected code and its terminal output into a shareable PNG.

## Features

**Capture**
- Three modes: **Code Only**, **Terminal Only** and **Code + Terminal** (default).
- Original line numbers and syntax highlighting (Shiki, Night Owl theme).
- Output from running your selection, from a command you ran in the terminal, from a saved notebook cell, pasted, or typed.
- Output labels show where the text came from. Edited and manual output has no exit status.
- **Run Command & Capture** runs a terminal command and captures its output.

**Running a selection** (Python, JavaScript, Bash, PowerShell, Ruby)
- **Selection Only**: runs just the selected code in a new process.
- **Run With Context**: runs line ranges you approve, then the selection. Only the selection appears in the image.
- Program input: type while the program runs, then **Send**, **End input** or **Cancel Execution**.
- Exit status and real error messages.

**Appearance and export**
- Midnight, Ocean, Graphite, Plum or Transparent background.
- Padding, border radius, font sizes, card shadow, line numbers, window controls, filename and section labels.
- PNG: fit to content (up to 2×), 1080 × 1350, 1920 × 1080, or custom (320 to 4096 px).

**Privacy**
- Local paths in output are hidden by default, and the machine name and `user@host` are masked.
- Commands are shortened (for example `python main.py`) and shell prompt lines are removed.

## Usage
1. Select code, right-click and choose **CodeShot: Capture 📸**. The camera is also in the editor title bar and status bar.
2. Choose where the output comes from, or **Code Only**.
3. Adjust the **Appearance**, **Code**, **Output** and **Export** tabs.
4. Click **Save PNG**.

For terminal output alone, run **CodeShot: Capture 📸** from the Command Palette with nothing selected.

| Command | What it does |
|---|---|
| CodeShot: Capture 📸 | Capture the selection, or terminal output when nothing is selected |
| CodeShot: Run Selection & Capture | Run the selection and capture it |
| CodeShot: Run Command & Capture | Run a terminal command and capture it |

| Setting | Default | Meaning |
|---|---|---|
| `codeshot.interpreters` | `{}` | Executables for `python`, `javascript`, `shellscript`, `powershell`, `ruby` (user settings only) |
| `codeshot.runTimeoutSeconds` | `120` | Run limit, not counting time Python waits for input |

## Limitations
- **No attachment to live sessions.** CodeShot cannot read variables from a running Jupyter kernel, Python Interactive Window or REPL. Saved notebook cell output can be captured; it may be from an earlier run.
- Context lines run again. Leave out slow work and code that writes files or databases.
- Running code uses your permissions and is not sandboxed. It is disabled in Restricted Mode.
- Input goes through a pipe, not a terminal: `getpass` and full-screen programs may fail.
- Only Python reports that it is waiting for input. Output and error streams may be ordered slightly differently than in a terminal.
- PowerShell: `Read-Host` shows the typed text twice, and error line numbers count from the selection, not the file.
- C++, C#, Dart, TypeScript and other languages can be highlighted but not run. Use terminal or manual output.
- Python virtual environments are not detected. Set `codeshot.interpreters`.
- Multiple cursors: only the first selection is captured.
- Email addresses, tokens, keys and machine names of three characters or fewer are not masked.
- Terminal capture needs VS Code Shell Integration (not available in `cmd.exe`).
- Program ANSI colors are not kept. Images hold at most 150 lines of code and 150 of output.
- Path detection is pattern-based and source code is never masked. **Check every image before sharing.**
- Appearance settings are not remembered between captures. No image clipboard copy or other export formats.

**Tested platforms:** Linux with VSCodium. Windows and macOS have not been verified.

## Install
Requires VS Code 1.99 or later. Earlier versions often delivered no terminal output to extensions.

    code --install-extension abdullah-ahmed.codeshot-studio-abdullah

Or search for **CodeShot Studio** in the Extensions view.

## Development
Requires Node.js 20 or later.

    npm ci
    npm test              # compile, bundle and run core tests
    npm run test:data     # optional: pandas, NumPy and scikit-learn
    npm run package       # build the .vsix

Core tests skip, with a reason, when Python, Bash or PowerShell is not installed. Press **F5** in VS Code to start an Extension Development Host.

## Built with
TypeScript, JavaScript, HTML, CSS, the VS Code Extension API, Canvas 2D and Node.js. Shiki is the only runtime dependency; it is bundled into one file with esbuild.

| Path | Contents |
|---|---|
| `src/` | Extension: commands, capture, terminal recording, execution, export |
| `media/` | Webview: card rendering, interface, path sanitizing |
| `test/` | Core tests; `test/optional/` needs data libraries |

## License
[MIT](LICENSE) © 2026 Abdullah Ahmed Abdulhamid
