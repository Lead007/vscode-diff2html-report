# Change Log

All notable changes to the "diff2html-report" extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/).

## [0.9.3] - 2026-12-13

### Fixed

- Fixed deleting a change item from the editor. The confirmation dialog result was incorrectly treated as an object, preventing the item from being removed until the page was refreshed.

## [0.9.2] - 2026-12-09

### Added

- The Change Item editor now shows whether each changed symbol and file-level change is associated with any change item. A compact status icon indicates the state, with a tooltip explaining it.

- File-level changes now show whether their contents were added, deleted, or modified, and also show a renamed badge when the file was renamed.

### Changed

- Clicking a file in the Change Item page file list no longer forces the diff panel to scroll into view when the file list is short. The page scrolls to the diff panel only when the file list occupies more than half of the viewport height, or when the file is selected from a change item tree with **Show file diff**.

### Fixed

- Fixed files deleted in the selected revision not opening from the file list on the Change Item page. The file list, anchors, and per-file selection counts now all use the old path for deleted files; previously they used `/dev/null`, so the diff panel showed the empty state, selection counts were missing, and multiple deleted files produced duplicate list keys.

- The file list in the change-item report (preview and exported HTML) is now rendered as plain text instead of a link, since the same file can appear in multiple change items and a per-file anchor would be duplicated and ambiguous.

- Fixed printing and PDF export of the report: off-screen file blocks and change-item cards are now fully rendered when printing, and the diff containers no longer clip their content, so pages are not left blank or mispaginated by the estimated placeholder heights.

## [0.9.1] - 2026-12-07

### Changed

- Reworked the Change Item page into a fixed, full-height layout with two independently scrolling columns: the page title, file list, and selected file's diff on the left, and the change item editor on the right. The page itself no longer scrolls, and each column has its own back-to-top button.

- The page now renders the diff of only the selected file instead of mounting every file up front, which keeps large changesets responsive. Files in the change-item tree now also have a context menu that switches the diff panel to that file, and file entries in the file list show a tooltip for the same action.

- The file list shows how many change items each file is already associated with, the total change-item count moved to the "Added change items" header, and the file diff panel was restyled without the surrounding card.

- Improved initial render performance on both preview pages (the change-item report preview and the legacy diff preview) by applying `content-visibility: auto` with a placeholder size to each change-item card and diff file block, so off-screen content is skipped until scrolled into view.

### Fixed

- Fixed `git diff` failing with `fatal: '<name>' is both a revision and a file` when the selected branch or tag had the same name as a file or directory in the working tree (for example, a branch named `main` alongside a `main` folder). The commit picker still shows the short ref name, but each branch, remote branch, and tag now carries its full ref name (`refs/heads/main`, `refs/remotes/origin/main`, `refs/tags/v1.0.0`), and the extension passes that full ref to `git diff`, the line-count pass, and symbol analysis, which is unambiguous. Entries that have no full ref — `HEAD`, `HEAD~n`, `--staged`, and revisions typed manually — keep using their displayed value, so their behavior is unchanged. Added a unit test asserting that the short label is preserved while the full ref is stored separately.

## [0.9.0] - 2026-11-30

### Added

- Added the configuration `diff2html-report.changeItemReportScope` (`all`, `selected`, or `none`, default `selected`) to control which files appear in the file list and which files the line count summarizes in change-item report previews and exports: all files, only files associated with at least one change item, or no file list and no line count.

- Added two commands, **Generate Diff Report in Browser** and **Generate Change Item Report in Browser**, available from the report quick-pick menu and the Command Palette. They open the interactive report in the system browser instead of a VS Code webview, keeping the heavy rendering work out of VS Code on memory-constrained machines. The report is served locally from a loopback HTTP server with a randomized access token that expires after one hour; VS Code must stay running while the page is open. The existing webview mode remains the default for the original commands.

- Added a report banner to the Diff report and the change-item report, shown in both the preview and the exported HTML. It replaces the plain title with the report title, repository name, generation date, diff range, view mode, statistics scope, and generating tool (extension display name and version), followed by metric cards for change items, files, added lines, and deleted lines. A scope note below the metrics explains which files the statistics cover and that binary and oversized files are not shown. The metrics respect `diff2html-report.changeItemReportScope`: with `none`, only the banner metadata and the scope note are displayed.

### Changed

- Extracted the page headers of the Diff preview, the change-item review page, and the change-item report preview into a shared `MyHeader` component and restyled them (sticky, bordered, and shadowed).

- Refreshed the change-item entry tree styling: function tags now use the `light` effect, file path labels get an accent left border and semibold weight, and the app icon background uses the primary theme color.

- Unified report export across hosts: exporting from a webview still saves through the extension dialog, while exporting from the browser page downloads the standalone HTML file directly. The export-unavailable message now refers to the report page rather than the webview, so it is accurate in both modes.

- Updated the empty-state hint on the change-item page to "Please add change items before preview."

- Documented the browser report option in the README, in both English and 简体中文.

- Reorganized the report actions in the SCM title bar into two submenus, **Generate Diff Report** and **Generate Change Item Report**, each offering an **In VS Code** and an **In Browser** variant. This exposes the browser commands from the SCM title menu while keeping the title bar uncluttered; the four commands remain available in the Command Palette and the report quick-pick menu.

- The report footer now shows the extension display name and version instead of fixed text.

### Fixed

- Fixed an issue in symbol analysis where renamed functions were not paired between the old and new revisions.

- Switching between the change-item editor and the report preview now scrolls back to the top of the page.

- Fixed the icon of the report quick-pick menu command (`diff2html-report.showMenu`). It previously used `$(collection)` n,which does not exist as a built-in codicon in VS Code versions before 1.105, so the SCM title-bar button rendered blank on older editors. It now uses `$(book)`, which has been available since early VS Code releases and is compatible with the declared minimum version (`^1.68.0`).

## [0.8.1] - 2026-11-23

### Changed

- Merged the English and Chinese READMEs into a single `README.md` with in-page language links, so the Chinese introduction is available directly on the Marketplace page and in the VS Code extension details page instead of opening GitHub. The README is now English first, followed by 简体中文. By the way, Updated `CONTRIBUTING.md`, `CONTRIBUTING.zh-cn.md`, and `SUPPORT.zh-cn.md` to reference the merged README.

### Removed

- Removed `README.zh-cn.md`; its content is now part of `README.md`.

### Fixed

- Fixed an exception thrown after exporting a report, caused by reading`fsPath` from an undefined`uri` (`Cannot read properties of undefined (reading 'fsPath')` ). The export handler now uses the path returned by the export helper and skips logging when the save dialog is cancelled.

## [0.8.0] - 2026-11-22

### Added

- On the Change Item page, each file-level change (the diff blocks that do not belong to any symbol) now has its own checkbox, so a single block can be associated with a change item instead of the whole file. Selected blocks are listed in the entry tree with their line number and can be removed individually. The file checkbox now selects symbols and file-level changes together.

### Changed

- Reworked function-level diff analysis. Affected functions are now located from the existing diff blocks, and old/new functions are paired using context lines, same-name changes within a change group, unique renames, and an anchor fallback. This avoids pairing unrelated additions and deletions in the same block by position, and changes inside nested symbols are attributed to their outermost function.

### Fixed

- Fixed the misalignment between the two columns of the side-by-side view in the change item preview, report and exported HTML, which happened when the old and new sides had a different number of lines because placeholder rows were not rendered.

## [0.7.3] - 2026-11-21

### Added

- When more than one workspace folder is open, the extension now asks you to choose the workspace the report is generated for instead of always using the first one. If only one workspace folder is open, the report is generated for it directly.

- Display some recent commits in the commit selection dropdown. The max count is set by configuration `diff2html-report.recentCommitCount`.

- Add a "Generate report (HTML)" button to the navigation bar of the SCM title. It opens a menu to choose between the Diff Report and the Change Item Report, and both commands are also available in the overflow menu of the SCM title.

- Show a footer in the Diff preview, the change item report preview and their exported HTML reports, linking to the Marketplace page and the GitHub repository. It can be turned off with the configuration `diff2html-report.showFooter` (enabled by default).

- Add a back-to-top button to the change items page, the report preview page and the Diff preview page.

- Progress notifications shown while loading refs and generating reports can now be cancelled.

### Changed

- Refined several fields in `package.json` so the extension's metadata is clearer and more accurate.

- Reduced the packaged extension size from about 10.3 MB to about 1.7 MB. `vue` is now a development dependency, since the webview ships prebuilt and self-contained assets, and the optional `highlight.js` files pulled in by `diff2html` are no longer packaged.

- Removed `--submodule` from the supported diff options, since it is rarely used and may produce incorrect results. Specify submodule content through the configuration `diff2html-report.filter` if needed.

- Rewrote the README, added the Chinese README, CONTRIBUTING, SECURITY, SUPPORT documents and GitHub issue templates, and aligned the configuration descriptions with the actual behavior.

### Fixed

- Fixed the document title of HTML reports exported from the Diff preview page, which did not match the report header.

## [0.7.1] - 2026-11-12

### Added

- In the change page, add an el-splitter between the diff files and change items cards to allow resizing both panels.

### Changed

- Line count is also displayed on the Change Item page and the change item report. The configuration `diff2html-report.drawLineCount` has been removed.

- Improved analysis of the file's symbol tree: child symbol differences are no longer shown when the parent symbol has changes.

- In the change page, different symbol changes now display distinct icons and tooltip text. Icons are provided by `@vscode/codicons`, matching the symbol icons in the VS Code outline view.

- Added classes and structs to the symbol kinds analyzed by default.

- Renamed all occurrences of "function" to "symbol" in displayed text, since the plugin's diff analysis is not limited to function-type symbols.

- Fine-tuned the font sizes of some UI text.

- The change preview page now also displays the content of change items.

### Fixed

- Fix the bug that on the Change Item page, the file list display deleted files as '/dev/null', while renamed files only show the new file path.

- Delete configuration instructions which no longer exist in the Chinese readme.

- Fixed an incorrect Mustache template path when exporting to HTML.

- Fixed the bug that the `el-card` for editing a change item was stretched unexpectedly when the change item title was too long.

## [0.6.2] - 2026-11-08

### Added

- In the change item report, it is supported to display diff lines in a side-by-side view type. The view type is still set through the configuration `diff2html-report.defaultViewType`.

## Changed

* The `diff2html` preview page is implemented using Vue instead of native HTML. It also supports switching between light and dark themes.

* Some common functions and localization strings shared by the two webview pages have been abstracted.

* Unified the tag labels for added, changed, and deleted states across file and function changes, and now color-code each type.

* The change preview page now also displays the list of changed files.

### Removed

The configuration `useOnlineResources` is removed, since the exported page's CSS styles  can be obtained from the webview page's stylesheet. Exporting CSS styles from the webview allows the exported page to support light and dark themes. It also ensures the style of the exported page stays consistent with the webview preview page.

### Fixed

Fix the bug that on the Diff Review page, the old and new line numbers may be arranged vertically instead of horizontally correctly.

## [0.6.0] - 2026-11-05

### Added

- Add the **Generate Change Item Report** command to review changes between Git revisions at the function and file level. Function-level diff analysis matches changed functions across revisions and showing focused context for large functions.
- Add a review Webview for selecting changed functions or file-level diffs, organizing them into change items, and adding titles and descriptions.
- Add HTML preview and standalone export for function change reports, with light and dark themes.

## [0.5.0] - 2026-09-01

### Added

- The configuration `diff2html-report.defaultDiffOptions` has been added as default `git diff` options when generating the diff report.

## [0.4.0] - 2026-08-31

### Changed

- Use CSS native styles instead of Bulma to render the `Save as HTML file` options and buttons in the `diff2html` preview interface.

### Fixed

- Fix the bug that after an HTML file has been exported, if the path contains "#" characters or non-ASCII characters, the file cannot be opened through the button in the vscode prompt box.

## [0.3.1] - 2026-03-26

### Fixed

- Fix the bug that the configuration `diff2html-report.filter` does not work when there are more than one filter. The type of configuration has been changed to `array`.

## [0.3.0] - 2026-01-24

### Added

- Popping up progress bar prompts during potentially time-consuming operations, including getting git refs, generating HTML page, and exporting the page, to avoid page freezes.
- Add `release` command in `package.json`.

### Changed

- When rendering the page, use CSS and JS files from the npm package instead of from the extension source directory. Therefore, remove the CSS and JS library files from the extension source code directory.

## [0.2.1] - 2026-01-19

### Fixed

- Fix the bug that the configuration `diff2html-report.defaultViewType` does not take effect.
- Fix the debug command in `package.json`.

## [0.2.0] - 2026-01-18

### Added

- The configuration `diff2html-report.maxGitDiffFileSize` has been added as the max byte length of git diff output.
- Two buttons have been added to the prompt window for exporting reports, which user can click to open the report or its folder.
- Improve the README file.
- Optimize the building and packaging process.

## [0.1.0] - 2026-01-16

### Added

Initial release.

[0.9.3]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.9.3
[0.9.2]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.9.2
[0.9.1]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.9.1
[0.9.0]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.9.0
[0.8.1]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.8.1
[0.8.0]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.8.0
[0.7.3]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.7.3
[0.7.1]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.7.1
[0.6.2]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.6.2
[0.6.0]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.6.0
[0.5.0]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.5.0
[0.4.0]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.4.0
[0.3.1]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.3.1
[0.3.0]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.3.0
[0.2.1]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.2.1
[0.2.0]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.2.0
[0.1.0]: https://github.com/Lead007/vscode-diff2html-report/releases/tag/0.1.0