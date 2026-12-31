# Memo Sidebar for SiYuan

[简体中文](README.zh-CN.md)

Read your inline memos alongside the current document. Search the original text or memo, jump to a passage and edit its memo without leaving the sidebar.

![Illustration of the sidebar and highlighted text](preview.png)

## Installation

Requires SiYuan 3.9.1 or later. Download **package.zip** from the [latest release](https://github.com/gradyyoung/siyuan-memo-sidebar/releases/latest). Choose **Bazaar → Downloaded → Install local package**, select the ZIP and enable Memo Sidebar. Open the speech bubble in the right panel.

## Using the sidebar

Select some text and add an inline memo in SiYuan. Block attribute memos are excluded.

- Click a memo to highlight the passage. Expand folded content if needed.
- On desktop, hold Command or Ctrl and click marked text to reveal its memo.
- On desktop and mobile, the panel highlights visible memos and prioritizes the topmost one. Reopening the mobile panel follows your reading position. Searching or editing pauses tracking.
- Double-click or press F2 to edit. Click outside the card or press Command/Ctrl + Enter to save. Escape cancels. A failed save keeps the draft open.
- Right-click, press Delete on a focused card or choose Delete while editing. Confirm to remove the memo and keep the passage.
- On mobile, open the right panel beside Outline. Tap to jump to the text or double-tap to edit. Reverse navigation is desktop only.

## Data and limitations

The plugin uses SiYuan kernel APIs to read the active document and update the containing block. It sends no notes to third parties. Avoid concurrent edits to the same block. Adjacent spans with identical memos are treated as one selection. Editing is plain text and may remove rich HTML formatting from a memo.

## Development

No build step is needed. Install the test dependency with `npm install --ignore-scripts --no-save jsdom@25.0.1`, run `node test.cjs` and package with `bash package.sh`. For subsequent releases, increment the version in plugin.json, update CHANGELOG.md and push the corresponding vX.Y.Z tag.

[MIT License](LICENSE)
