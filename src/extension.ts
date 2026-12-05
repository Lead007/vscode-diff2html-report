/// <reference types="node" />

// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import { CommitSelection, getGitRefs, getRecentCommit, getSelection, selectCommit, selectDiffOptions, selectRepo } from './selection';
import * as diff2html from 'diff2html';
import type { OutputFormatType } from 'diff2html/lib/types';
import { ExportContent, ExportData, exportHtml } from './htmlTemplate';
import { findChangedFunctions } from './documentSymbols';
import type { ChangedFileFunctions } from './documentSymbols';
import { init, localize } from 'vscode-nls-i18n';
import { getLineCount, runGitDiffCommand } from './scmHelper';
import { randomBytes } from 'crypto';
import * as path from 'path';
import { appendLog, logger } from './logger';
import { BrowserReportServer } from './browserReport';

const WEBVIEW_PREFIX = 'diff2html-report.webview.';
const BANNER_PREFIX = 'diff2html-report.webview.banner.';
const DIFFVIEW_PREFIX = 'diff2html-report.webview.diffview.';
const CHANGE_ITEM_PREFIX = 'diff2html-report.webview.changeitems.';

/**
 * @brief 统计 git diff 输出中涉及的文件数。
 */
function countDiffFiles(diffContent: string): number {
	return diffContent.split('\n').filter(line => line.startsWith('diff --git ')).length;
}

async function getl18nWithPrefix(extensionUri: vscode.Uri, prefixes: string[]): Promise<Record<string, string>> {
	const localizationUri = vscode.Uri.joinPath(extensionUri, 'package.nls.json');
	const localizationBytes = await vscode.workspace.fs.readFile(localizationUri);
	const localizationEntries = JSON.parse(new TextDecoder().decode(localizationBytes)) as Record<string, string>;

	const result: Record<string, string> = {};

	for (const key of Object.keys(localizationEntries)) {
		for (const prefix of prefixes) {
			if (key.slice(0, key.lastIndexOf('.') + 1) !== prefix) {
				continue;
			}

			// 去掉命中的 prefix 和点，作为新 key
			result[key.slice(prefix.length)] = localize(key);
		}
	}
	return result;
}

// This method is called when your extension is activateds
// Your extension is activated the very first time the command is executed
export function activate(context: vscode.ExtensionContext) {
	init(context.extensionPath);

	// 获取 Git 扩展
	const gitExtension = vscode.extensions.getExtension('vscode.git');
	if (!gitExtension) {
		return;
	}

	const git = gitExtension.exports.getAPI(1);
	// 服务在首次生成浏览器报告时才启动，并由扩展订阅负责释放。
	const browserReportServer = new BrowserReportServer(context.extensionUri);

	context.subscriptions.push(logger);
	context.subscriptions.push(browserReportServer);
	context.subscriptions.push(
		vscode.commands.registerCommand('diff2html-report.showMenu', async (uri?) => {
			const items = [
				{
					id: 'diff',
					label: '$(git-compare) ' + localize('diff2html-report.command.generateDiffReport'),
					description: localize('diff2html-report.showMenu.diff.description'),
					detail: localize('diff2html-report.showMenu.diff.detail'),
				},
				{
					id: 'diffBrowser',
					label: '$(globe) ' + localize('diff2html-report.command.generateDiffReport.inBrowser'),
					description: localize('diff2html-report.showMenu.diff.description'),
					detail: localize('diff2html-report.showMenu.browser.detail'),
				},
				{
					id: 'changeItem',
					label: '$(checklist) ' + localize('diff2html-report.command.generateChangeItemReport'),
					description: localize('diff2html-report.showMenu.changeItems.description'),
					detail: localize('diff2html-report.showMenu.changeItems.detail'),
				},
				{
					id: 'changeItemBrowser',
					label: '$(globe) ' + localize('diff2html-report.command.generateChangeItemReport.inBrowser'),
					description: localize('diff2html-report.showMenu.changeItems.description'),
					detail: localize('diff2html-report.showMenu.browser.detail'),
				},
			];

			const picked = await vscode.window.showQuickPick(items, {
				title: localize('diff2html-report.showMenu.title'),
				placeHolder: localize('diff2html-report.showMenu.placeHolder'),
				ignoreFocusOut: true,
			});

			if (!picked) { return; }

			const commands: Record<string, string> = {
				diff: 'diff2html-report.generateDiffReport',
				diffBrowser: 'diff2html-report.generateDiffReport.inBrowser',
				changeItem: 'diff2html-report.generateChangeItemReport',
				changeItemBrowser: 'diff2html-report.generateChangeItemReport.inBrowser',
			};

			await vscode.commands.executeCommand(commands[picked.id]);
		})
	);
	/**
	 * @brief 注册浏览器模式命令别名，保留原有命令的 Webview 默认行为。
	 */
	context.subscriptions.push(
		vscode.commands.registerCommand('diff2html-report.generateDiffReport.inBrowser', () =>
			vscode.commands.executeCommand('diff2html-report.generateDiffReport', undefined, true)),
		vscode.commands.registerCommand('diff2html-report.generateChangeItemReport.inBrowser', () =>
			vscode.commands.executeCommand('diff2html-report.generateChangeItemReport', undefined, true)),
	);
	/**
	 * @brief 注册 SCM 标题栏二级菜单使用的短标题命令，委托到对应的报告命令。
	 * @details 这些命令仅在子菜单中出现，已在 package.json 的 commandPalette 中隐藏。
	 */
	context.subscriptions.push(
		vscode.commands.registerCommand('diff2html-report.diffReport.inWebview', () =>
			vscode.commands.executeCommand('diff2html-report.generateDiffReport', undefined, false)),
		vscode.commands.registerCommand('diff2html-report.diffReport.inBrowser', () =>
			vscode.commands.executeCommand('diff2html-report.generateDiffReport', undefined, true)),
		vscode.commands.registerCommand('diff2html-report.changeItemReport.inWebview', () =>
			vscode.commands.executeCommand('diff2html-report.generateChangeItemReport', undefined, false)),
		vscode.commands.registerCommand('diff2html-report.changeItemReport.inBrowser', () =>
			vscode.commands.executeCommand('diff2html-report.generateChangeItemReport', undefined, true)),
	);
	// 在 SCM 提供者上注册命令
	/**
	 * @brief 生成完整 Diff 报告；浏览器别名通过 openInBrowser 切换页面承载方式。
	 */
	context.subscriptions.push(
		vscode.commands.registerCommand('diff2html-report.generateDiffReport', async (uri?, openInBrowser = false) => {
			appendLog(`Command 'diff2html-report.generateDiffReport' executing...`);
			const extensionConfig = vscode.workspace.getConfiguration('diff2html-report');
			// 获取当前仓库
			const selectedRepoPath = await selectRepo(git.repositories.map((repo: any) => repo.rootUri.fsPath));
			if (!selectedRepoPath) {
				return;
			}

			const selected = await selectTwoCommits(selectedRepoPath);

			if (!selected) {
				return;
			}

			const selectedBase = selected.base;
			const selectedCur = selected.current;
			const enableOptionsStr = selected.options;
			const baseRevision = selectedBase.revision ?? selectedBase.label;
			const currentRevision = selectedCur.revision ?? selectedCur.label;

			const htmlContent = await vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				cancellable: true
			}, async (progress) => {
				progress.report({ message: localize('diff2html-report.progress.executingDiff') });

				const diffContent = await runGitDiffCommand(selectedRepoPath, [baseRevision, currentRevision, ...enableOptionsStr]);
				if (!diffContent) {
					return;
				}

				const configuration = {
					drawFileList: true,
					matching: 'lines',
					outputFormat: extensionConfig.get<string>('defaultViewType') as OutputFormatType,
				} as diff2html.Diff2HtmlConfig;


				// 使用Diff2Html渲染
				progress.report({ message: localize('diff2html-report.progress.generatingReport') });
				return {
					html: diff2html.html(diffContent, configuration),
					fileCount: countDiffFiles(diffContent),
				};
			});
			if (!htmlContent) {
				return;
			}

			const [totalAdded, totalDeleted] = await getLineCount(selectedRepoPath, baseRevision, currentRevision, enableOptionsStr);

			// 生成最终的webview html内容
			const webViewContext = {
				htmlContent: htmlContent.html,
				totalAdded,
				totalDeleted,
				labels: await getl18nWithPrefix(context.extensionUri, [WEBVIEW_PREFIX, BANNER_PREFIX, DIFFVIEW_PREFIX]),
				showFooter: extensionConfig.get<boolean>('showFooter'),
				reportMeta: {
					repositoryName: path.basename(selectedRepoPath),
					rangeFrom: selectedBase.label,
					rangeTo: selectedCur.label,
					generatedAt: new Date().toLocaleDateString(),
					tool: `${localize('displayName')}  v${context.extension.packageJSON.version}`,
					viewType: (extensionConfig.get<string>('defaultViewType') ?? 'side-by-side') as 'line-by-line' | 'side-by-side',
					fileCount: htmlContent.fileCount,
				},
			};
			if (openInBrowser) {
				// 浏览器模式复用上方生成的数据，只改变页面的承载位置。
				try {
					await browserReportServer.openReport(
						'legacy-diff-preview.html',
						localize('diff2html-report.webview.diffview.title'),
						webViewContext,
						'__LEGACY_DIFF_PREVIEW_DATA__',
					);
				} catch (error) {
					appendLog(`Failed to open diff report in browser: ${String(error)}`);
					vscode.window.showErrorMessage(localize('diff2html-report.browserOpenError', String(error)));
					return;
				}
			} else {
				// 默认仍在 Webview 中打开，并保留 VS Code 原有的导出消息处理。
				await showVuePage(context, 'legacy-diff-preview.html', localize('diff2html-report.webview.diffview.title'),
					webViewContext, '__LEGACY_DIFF_PREVIEW_DATA__',
					async (message: ExportData) => {
						if (message.type !== 'exportReport') {
							return;
						}

						try {
							const exportPath = await exportHtml(context.extensionUri, 'diff-report', message.content);
							if (exportPath) {
								appendLog(`Diff report exported to '${exportPath}'.`);
							}
						} catch (error) {
							appendLog(`Failed to export diff report: ${String(error)}`);
							vscode.window.showErrorMessage(localize('diff2html-report.commandErrorText', String(error)));
						}
					});
			}

			appendLog(`Command 'diff2html-report.generateDiffReport' executed.`);

		})
	);

	/**
	 * @brief 生成更改项报告；浏览器别名仍复用同一份分析结果。
	 */
	context.subscriptions.push(
		vscode.commands.registerCommand('diff2html-report.generateChangeItemReport', async (uri?, openInBrowser = false) => {
			appendLog(`Command 'diff2html-report.generateChangeItemReport' executing...`);
			const extensionConfig = vscode.workspace.getConfiguration('diff2html-report');
			// 获取当前仓库
			const selectedRepoPath = await selectRepo(git.repositories.map((repo: any) => repo.rootUri.fsPath));
			if (!selectedRepoPath) {
				return;
			}

			const selected = await selectTwoCommits(selectedRepoPath);

			if (!selected) {
				return;
			}

			const selectedBase = selected.base;
			const selectedCur = selected.current;
			const enableOptionsStr = selected.options;
			const baseRevision = selectedBase.revision ?? selectedBase.label;
			const currentRevision = selectedCur.revision ?? selectedCur.label;

			const webViewContext = await vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				cancellable: true
			}, async (progress) => {
				progress.report({ message: localize('diff2html-report.progress.executingDiff') });

				const diffContent = await runGitDiffCommand(selectedRepoPath, [baseRevision, currentRevision, ...enableOptionsStr]);
				if (!diffContent) {
					return;
				}

				progress.report({ message: localize('diff2html-report.progress.analyzingSymbols') });

				const diffInfo = diff2html.parse(diffContent, { drawFileList: true, matching: 'lines', outputFormat: extensionConfig.get<string>('defaultViewType') as OutputFormatType });
				let changedFunctions: ChangedFileFunctions[];
				try {
					changedFunctions = await findChangedFunctions(
						selectedRepoPath,
						diffInfo,
						baseRevision,
						currentRevision,
						(current, total, filePath) => {
							progress.report({
								message: localize('diff2html-report.progress.analyzingSymbolsProgress', filePath, String(current), String(total)),
								increment: current === 0 ? 0 : ((1 / total) * 100)
							});
						}
					);
				} catch (error) {
					vscode.window.showErrorMessage(localize('diff2html-report.commandErrorText', String(error)));
					return;
				}

				const labels = await getl18nWithPrefix(context.extensionUri, [WEBVIEW_PREFIX, BANNER_PREFIX, CHANGE_ITEM_PREFIX]);

				const configs = {
					viewType: extensionConfig.get<string>('defaultViewType'),
					changeItemReportScope: extensionConfig.get<'all' | 'selected' | 'none'>('changeItemReportScope'),
					showFooter: extensionConfig.get<boolean>('showFooter')
				};
				return {
					diffInfo,
					changedFunctions,
					labels,
					configs,
					reportMeta: {
						repositoryName: path.basename(selectedRepoPath),
						rangeFrom: selectedBase.label,
						rangeTo: selectedCur.label,
						generatedAt: new Date().toLocaleDateString(),
						tool: `${localize('displayName')}  v${context.extension.packageJSON.version}`,
						viewType: (configs.viewType ?? 'side-by-side') as 'line-by-line' | 'side-by-side',
						fileCount: diffInfo.length,
					},
				};
			});

			if (!webViewContext) {
				return;
			}

			if (openInBrowser) {
				// 报告分析仍由扩展完成，仅将交互页面交给外部浏览器渲染。
				try {
					await browserReportServer.openReport(
						'change-items-page.html',
						localize('diff2html-report.webview.changeitems.panelTitle'),
						webViewContext,
						'__DIFF_REVIEW_DATA__',
					);
				} catch (error) {
					appendLog(`Failed to open change items report in browser: ${String(error)}`);
					vscode.window.showErrorMessage(localize('diff2html-report.browserOpenError', String(error)));
					return;
				}
			} else {
				// 未选择浏览器模式时维持原有 Webview 预览与导出流程。
				await showVuePage(context, 'change-items-page.html', localize('diff2html-report.webview.changeitems.panelTitle'),
					webViewContext, '__DIFF_REVIEW_DATA__',
					async (message: ExportData) => {
						if (message.type !== 'exportReport') {
							return;
						}

						try {
							const exportPath = await exportHtml(context.extensionUri, 'change-items-report', message.content);
							if (exportPath) {
								appendLog(`Change items report exported to '${exportPath}'.`);
							}
						} catch (error) {
							appendLog(`Failed to export change items report: ${String(error)}`);
							vscode.window.showErrorMessage(localize('diff2html-report.commandErrorText', String(error)));
						}
					});
			}

			appendLog(`Command 'diff2html-report.generateChangeItemReport' executed`);
		})
	);
}

async function selectTwoCommits(repoPath: string): Promise<{ base: CommitSelection, current: CommitSelection, options: string[] } | undefined> {
	const extensionConfig = vscode.workspace.getConfiguration('diff2html-report');
	// 显示进度窗口并获取引用
	const commits = await vscode.window.withProgress({
		location: vscode.ProgressLocation.Notification,
		cancellable: true
	}, async (progress) => {
		progress.report({ message: localize('diff2html-report.progress.loadingRefs') });
		const refs = await getGitRefs(repoPath);

		progress.report({ message: localize('diff2html-report.progress.loadingRefsMessage') });
		const head = {
			label: "HEAD",
			description: localize('diff2html-report.commitOption.description.head'),
			detail: localize('diff2html-report.commitOption.detail.head'),
			revision: 'HEAD^{commit}'
		};

		const input = {
			label: localize('diff2html-report.commitOption.label.inputPrompt'),
			description: localize('diff2html-report.commitOption.description.inputPrompt'),
			detail: localize('diff2html-report.commitOption.detail.inputPrompt'),
			isCustom: true
		};

		// 最近的提交
		const recentCommitCount = extensionConfig.get<number>('recentCommitCount') || 5;
		const recentCommits = await getRecentCommit(repoPath, recentCommitCount);
		const recentCommitItems = recentCommits.map((commit, index) => ({
			label: `HEAD~${index + 1}`,
			description: commit.refs ? `${commit.hash} (${commit.refs})` : commit.hash,
			detail: commit.message,
			revision: `HEAD~${index + 1}^{commit}`
		}));

		// 获取分支和标签
		const localBranches = await Promise.all(refs
			.filter(ref => ref.type === 0) // 本地分支
			.map(ref => getSelection(ref, localize('diff2html-report.commitOption.description.local'))));

		const remoteBranches = await Promise.all(refs
			.filter(ref => ref.type === 1) // 远程分支
			.map(ref => getSelection(ref, localize('diff2html-report.commitOption.description.remote'))));

		const tags = await Promise.all(refs
			.filter(ref => ref.type === 2) // Tag
			.map(ref => getSelection(ref, localize('diff2html-report.commitOption.description.tag'))));
		return [head, input, ...recentCommitItems, ...localBranches, ...remoteBranches, ...tags];
	});

	// 选择基线版本
	let base = await selectCommit(commits, localize('diff2html-report.commitOption.placeHolder.base'));

	if (!base) {
		return;
	}

	// 选择当前版本时，插入暂存区选项
	commits.splice(1, 0, {
		label: '--staged',
		description: localize('diff2html-report.commitOption.description.staged'),
		detail: localize('diff2html-report.commitOption.detail.staged')
	});

	let current = await selectCommit(commits, localize('diff2html-report.commitOption.placeHolder.current'));

	if (!current) {
		return;
	}

	// 选择git diff参数
	const options = await selectDiffOptions(extensionConfig);

	return { base, current, options };
}

async function showVuePage(
	context: vscode.ExtensionContext,
	pageFileName: string,
	title: string,
	webViewContext: unknown,
	webViewContextName: string,
	onDidReceiveMessage?: (message: any) => void) {
	const webviewRoot = vscode.Uri.joinPath(context.extensionUri, 'webview', 'vue-dist');

	const panel = vscode.window.createWebviewPanel(
		'diff2html-report-VuePreview',
		title,
		vscode.ViewColumn.Active,
		{
			enableScripts: true,
			retainContextWhenHidden: true,
			localResourceRoots: [webviewRoot],
		},
	);

	const nonce = randomBytes(16).toString('base64');
	const templateUri = vscode.Uri.joinPath(webviewRoot, pageFileName);
	const templateBytes = await vscode.workspace.fs.readFile(templateUri);
	let html = new TextDecoder().decode(templateBytes);
	const initialData = JSON.stringify(webViewContext).replace(/</g, '\\u003c');
	html = html
		.replace(/(src|href)="\.\/([^"]+)"/g, (_match, attribute: string, assetPath: string) => {
			const assetUri = vscode.Uri.joinPath(webviewRoot, ...assetPath.split('/'));
			return `${attribute}="${panel.webview.asWebviewUri(assetUri)}"`;
		})
		.replace('<script type="module"', `<script nonce="${nonce}" type="module"`)
		.replace(
			'</head>',
			`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${panel.webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}' ${panel.webview.cspSource}; font-src ${panel.webview.cspSource} data:; connect-src ${panel.webview.cspSource};"><script nonce="${nonce}">window.${webViewContextName} = ${initialData};</script></head>`,
		);
	panel.webview.html = html;
	if (onDidReceiveMessage) {
		panel.webview.onDidReceiveMessage(onDidReceiveMessage);
	}
}
