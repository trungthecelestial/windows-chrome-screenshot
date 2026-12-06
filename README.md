# Screenshot

A Chrome extension (Manifest V3) that captures a selected area, the visible area, or the full page. Each capture is copied to the clipboard, and a toast offers to save it as a PNG file.

## Install

The extension is loaded unpacked, so there is no build step.

1. Clone the repo: `git clone https://github.com/trungthecelestial/windows-chrome-screenshot.git`
2. Open `chrome://extensions` in Chrome (or any Chromium browser).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the cloned folder.
5. Pin the extension from the puzzle-piece menu if you want its icon in the toolbar.

After editing any file, click the reload icon on the extension's card in `chrome://extensions`.

## Use

Click the toolbar icon and pick a mode:

| Mode | What it does | Shortcut |
| --- | --- | --- |
| Capture selected area | Drag a rectangle over the page. Press Esc to cancel. | `Alt+Shift+S` |
| Capture visible area | Captures what is currently in the viewport. | not set |
| Capture full page | Scrolls and stitches the whole page. | not set |

After a capture the image is copied to the clipboard and a toast appears with **Save** (downloads a PNG) and, if copying failed, **Copy** to retry.

### Shortcuts

Only the area capture has a default shortcut. To change it or set shortcuts for the other two, open `chrome://extensions/shortcuts`.

## Limitations

- It can't capture browser pages such as `chrome://` URLs or the Chrome Web Store, because extensions can't inject scripts there.
- Full-page capture of very tall pages stops at a size limit.

## Files

| File | Purpose |
| --- | --- |
| `manifest.json` | Extension manifest, permissions and keyboard commands. |
| `popup.html`, `popup.js` | The toolbar menu. |
| `background.js` | Service worker: handles the shortcuts, takes the captures and injects `capture.js`. |
| `capture.js` | Injected into the page: area selection, full-page stitching and the copy/save toast. |
| `icons/` | Toolbar and store icons. |

## Permissions

- `activeTab`: lets the extension capture the tab you invoke it on.
- `scripting`: injects `capture.js` into that tab on demand.

## License

[MIT](LICENSE)
