# Markdown Planet

A Progressive Web App (PWA) for viewing and editing local Markdown files. It installs from Chrome or Edge on Windows, macOS and Linux and registers with the system as an app for `.md` files, so it can become their default.

**Try it at [markdown-planet.com](https://markdown-planet.com).** It runs in the browser with nothing to sign up for, and your files never leave your computer.

<p align="center">
  <img src="docs/screenshot-light.png" width="49%" alt="Reading a document in the light theme, with the table of contents, alerts and a Mermaid diagram">
  <img src="docs/screenshot-dark.png" width="49%" alt="Editing in the dark theme, with the Markdown source next to the live preview">
</p>

## Features

- GitHub-style rendering: tables, task lists, alerts (`> [!NOTE]`), syntax highlighting, Mermaid diagrams, front matter.
- Tabs: each file opens in its own tab, in the same window. When the app starts, it restores the tabs from last time, except for files that no longer exist. A file the app is opened with (a double-click or "Open with") opens in a tab next to them.
- Automatic refresh when the file changes on disk.
- Editing with live preview (`Ctrl+E`) and saving to the same file (`Ctrl+S`). Each tab has its own undo history (`Ctrl+Z`, `Ctrl+Y`).
- Drag to resize the sidebar and the text column: drag the right edge of the sidebar, or the bar to the right of the text, which always stays centered. Double-click restores the default width.
- Images and links with relative paths, once access to the folder is granted.
- PDF export (**Export to PDF / Print** in the ⋮ menu, or `Ctrl+P` → "Save as PDF"): selectable text, working links, always the light theme, `<details>` expanded, and the file name as the suggested name.
- PDF to Markdown conversion: a `.pdf` you open or drag into the window becomes a new, unsaved `.md` tab. The conversion runs in the browser with pdf.js, without uploading the file anywhere. It recognizes headings, paragraphs, lists, tables, code, bold, italics and links, and removes repeated headers, footers and page numbers. The installed app also appears in the Windows "Open with" menu for `.pdf` files. Scanned PDFs have no text and are not converted (there is no OCR), and images are skipped.
- Table of contents, recent files, light and dark themes.
- Works offline. All libraries are local (`public/vendor`) and the app makes no external requests.
- Install offer: in a browser tab, the app offers to install itself once, a moment after it opens. Chrome, Edge and Samsung Internet (desktop and Android) show their own install prompt. Safari on iPhone, iPad and Mac, and Firefox on Android, get the steps for their menu. **Not now** keeps the offer away for 30 days. **Install app** in the ⋮ menu stays there, in browsers that can install it.

<p align="center">
  <img src="docs/resize-text-width.gif" width="100%" alt="Dragging the line to the right of the text makes the text column narrower and then wider, and the text reflows as it moves">
  <br>
  <em>Drag the line beside the text to change its width. The text stays centered, and a double-click restores the default.</em>
</p>

## Shortcuts

| Keys | Action |
|---|---|
| `Ctrl+O` | Open file |
| `Alt+N` or `+` in the tab bar | New file |
| `Ctrl+E` | Edit / view |
| `Ctrl+S`, `Ctrl+Shift+S` | Save, save as |
| `Ctrl+B` | Table of contents (in the editor: bold) |
| `Ctrl+P` | Export PDF / print |
| `F5` | Reload from disk |
| `Alt+←` | Back, after following a local link |
| `Alt+W` or middle-click on a tab | Close tab |
| `Alt+PageDown`, `Alt+PageUp` | Next, previous tab |
| `Ctrl+click` on a local link | Open in a new tab |

On a Mac, use `⌘` in place of `Ctrl` and `⌥` (Option) in place of `Alt`; `⌘R` reloads from disk.

## Development

The app is static files in `public/`, with no build step. Cloudflare Workers serves them as static assets at the root of https://markdown-planet.com, and only there: there is no workers.dev address, since every address would be a separate app to the browser, with its own installation, file permissions and saved tabs.

```bash
npm install
npm run dev      # http://localhost:8787
```

Every push to `main` deploys automatically through Cloudflare Workers Builds (`npx wrangler deploy`). The build history is in the dashboard: Worker → **Deployments** → **View build history**. To deploy manually, run `npm run deploy` while signed in to the account set by `account_id` in `wrangler.jsonc` (Aroundweb LLC, which also holds the `markdown-planet.com` zone).

The service worker (`public/sw.js`) fetches files from the network first and uses the cache only when offline or when the network takes longer than 3 seconds. This way installed apps pick up each deploy the next time they open, without mixing file versions. A window that is already open notices a deploy by itself: it compares the app's files with the ones it started with (at most once a minute when you return to it, and every 15 minutes) and shows a message with a **Refresh** button when they differ. If the `SHELL` list changes, change `CACHE` too, so the cache is refilled.

## Setting it as the default app

First open https://markdown-planet.com in Chrome or Edge and install the app. Then:

- **Windows**: right-click a `.md` file → **Open with** → **Choose another app** → **Markdown Planet** → **Always**.
- **Mac**: select a `.md` file in Finder → **File** → **Get Info** (`⌘I`) → under **Open with**, pick **Markdown Planet** → **Change All…**. Install it from Chrome or Edge: apps added to the Dock from Safari can't open files.
- **Linux**: open the **Open With** dialog of a `.md` file in the file manager, pick **Markdown Planet** and make it the default.

The first time a file opens this way, the browser asks whether the app may open files. Allow it and check the box to remember the choice.

## Feedback

This is a personal project, maintained in my spare time. Issues and ideas are welcome, but there are no promises.

## License

[MIT](LICENSE). The libraries in `public/vendor/` keep their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
