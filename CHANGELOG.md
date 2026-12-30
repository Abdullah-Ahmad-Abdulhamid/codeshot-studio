# Changelog

## 1.3.1
- The minimum VS Code version is now 1.99: on 1.93 and 1.94, VS Code often delivered no terminal output to extensions.
- Fixed: a dynamic import that VS Code 1.93 rejected, which stopped the preview from opening. The extension is now one bundled file.
- Fixed: parts of user names with spaces, and `file://` home paths, could remain visible in output.
- Fixed: closing the preview while a run was starting raised an error and could leave the program running.
- Restricted Mode no longer offers "Run a command".
- A notice appears when several selections exist and only the first is captured.
- Much smaller package.

## 1.3.0
- Code Only, Terminal Only and Code + Terminal capture modes.
- Terminal capture without a code selection (Command Palette).
- Menu label is now **CodeShot: Capture 📸**.
- Release preparation: full MIT license, repository metadata, portable tests with optional data-library tests.

## 1.2.0
- Fixed: `input()` raised EOFError because the code itself was sent through standard input.
- Program input panel with Send, End input and Cancel Execution; typed text appears in the output.
- Run With Context: approve earlier line ranges to run before the selection.
- Saved notebook cell output can be captured.
- Suggestion when a missing name is defined earlier in the file; tracebacks keep original line numbers.
- Camera button in the status bar. Default run limit is now 120 seconds.

## 1.1.0
- Transparent background is cropped to the card; checkerboard preview, Card shadow and Tight crop options.
- New **CodeShot: Run Selection & Capture** for Python, JavaScript, Bash, PowerShell and Ruby.
- Output source choices, clipboard paste, keep highlighted lines, restore, and an honest source label.
- Menu label is now **CodeShot: Capture**; camera button in the editor title bar.
- Running code and commands is disabled in Restricted Mode.

## 1.0.0
- New extension icon.
- Redesigned interface with Appearance, Code, Output and Export tabs and a live preview.
- Context menu and command renamed to **Capture with CodeShot Studio**.
- Folder names and paths are no longer offered, shown or run as commands.
- Private paths are hidden by default; machine name and `user@host` are masked too.
- Clearer terminal messages; echoed command lines are removed from output.

## 0.2.0
- Redesigned screenshot card, background themes, exit status and command sanitization.

## 0.1.1
- Editor context menu entry.

## 0.1.0
- First version: selection and terminal output capture, preview and PNG export.
