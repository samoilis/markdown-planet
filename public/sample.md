---
title: Sample document
tags: [markdown, demo]
---

# Markdown sample

This document shows what **Markdown Planet** supports: *italics*, **bold**, ~~strikethrough~~, `inline code`, [external links](https://commonmark.org) and <kbd>Ctrl</kbd> + <kbd>E</kbd> to edit.

> [!NOTE]
> Files you open from disk update automatically when another app changes them.

## Lists

- First item
- Second item
  - Nested
  - And another one
- Third item

1. Open a file
2. Press <kbd>Ctrl</kbd> + <kbd>E</kbd>
3. Save with <kbd>Ctrl</kbd> + <kbd>S</kbd>

### Task list

- [x] View `.md` files
- [x] Edit and save
- [ ] A cup of coffee

## Table

| Shortcut | Action | Note |
|:---------|:-------|-----:|
| `Ctrl+O` | Open | multiple selection |
| `Ctrl+E` | Edit | editor + preview |
| `Ctrl+S` | Save | to the same file |
| `Ctrl+B` | Contents | sidebar |
| `Ctrl+P` | Export PDF | "Save as PDF" |
| `F5` | Reload | from disk |

## Code

```js
// The app receives files from Windows through launchQueue.
launchQueue.setConsumer(async ({ files }) => {
  const file = await files[0].getFile();
  render(await file.text());
});
```

```python
def fib(n: int) -> list[int]:
    a, b = 0, 1
    out = []
    for _ in range(n):
        out.append(a)
        a, b = b, a + b
    return out
```

```diff
- old line
+ new line
```

## Alerts

> [!TIP]
> Drag a `.md` file anywhere into the window to open it.

> [!IMPORTANT]
> For images with a relative path (e.g. `./img/logo.png`), the app asks once for access to the folder.

> [!WARNING]
> If the file changes on disk while you have unsaved changes, you get a warning before anything is lost.

> [!CAUTION]
> Saving overwrites the original file.

## Diagram (Mermaid)

```mermaid
flowchart LR
  A[.md file] -->|double-click| B(Markdown Planet)
  B --> C{Edit?}
  C -->|Yes| D[Editor + preview]
  C -->|No| E[View]
  D -->|Ctrl+S| A
```

## Other

A paragraph with <mark>highlighting</mark>, H<sub>2</sub>O and x<sup>2</sup>.

<details>
<summary>Click for more</summary>

Hidden content inside `<details>`.

</details>

---

End of the sample. Now try the edit button ✏️ at the top right.
