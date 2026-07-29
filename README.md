# MarkdownGlass

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Tauri](https://img.shields.io/badge/Tauri-v2-24C8D8?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-2021%2F2024-DEA584?logo=rust&logoColor=white)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)

MarkdownGlass is a fast, lightweight Markdown editor with a minimalist frosted-glass look. Built using **Tauri v2** and **Rust**, it is designed to let you read and write Markdown files without extra clutter.

---

## Features

* **Sleek Glass Design:** A modern, frosted-glass user interface that stays out of your way.
* **Stealth Mode:** Pin the application on z-index, while it becomes mostly transparent, and all your clicks pass-through to the environment behind the application
* **Invisibility Toggle:** Toggle instant window invisibility with a quick global hotkey (`Ctrl+Shift+H`).
* **Always-on-Top Mode:** Keep your notes floating above other windows while research, coding, or reading.
* **Dark & Light Themes:** Toggle between dark and light modes according to your workflow.
* **Fast & Lightweight:** Built with Rust for instant startup times and low memory footprint.
* **Multi-Instance:** Open multiple files in separate windows at the same time without conflicts or global shortcut crashes.
* **Terminal Friendly:** Launch `mdglass yourfile.md` directly from your terminal or the Windows `Win + R` run dialog.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| (Hold) `Ctrl + Shift + H` | Quick Invisibility |
| `Ctrl+W` | Close window |
| `F1` | Open Keyboard Shortcuts help screen |
| `Esc` | Close help screen or active overlay |

---

## Quick Start (Development)

To run MarkdownGlass from source on your machine, ensure you have **Node.js** and **Rust** installed.

### 1. Clone the repository
```bash
git clone [https://github.com/kushaagr/markdown-glass.git](https://github.com/kushaagr/markdown-glass.git)
cd markdown-glass
```

### 3. Run in development mode

```bash
npm run tauri dev
```
**or**
```bash
cargo tauri dev
```

---

## Building for Production

To create an installer or binary package for your operating system:

```bash
npm run tauri build
```

The output installer will be placed in `src-tauri/target/release/bundle/`.

---

## How It Works

* **Frontend:** Built with vanilla JavaScript and `marked.js` for fast Markdown parsing.
* **Backend:** Built with **Tauri v2** and **Rust** for native operating system integration.
* **Command Line Access:** On Windows, the installer registers `mdglass` using Windows App Paths, making it available system-wide without changing your global `%PATH%`.

---

## License

This project is licensed under the MIT License - see the [LICENSE](https://www.google.com/search?q=LICENSE) file for details.