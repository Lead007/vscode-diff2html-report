/// <reference types="node" />

// The module 'vscode' contains the VS Code extensibility API
// Import the module and reference it with the alias vscode in your code below
import * as vscode from 'vscode';
import { getGitRefs, getRecentCommit, getSelection, selectCommit, selectDiffOptions, selectRepo } from './selection';
import * as diff2html from 'diff2html';
import type { OutputFormatType } from 'diff2html/lib/types';
import { ExportContent, ExportData, exportHtml } from './htmlTemplate';
import { findChangedFunctions } from './documentSymbols';
import type { ChangedFileFunctions } from './documentSymbols';
import { init, localize } from 'vscode-nls-i18n';
import { getLineCount, runGitDiffCommand } from './scmHelper';
import { randomBytes } from 'crypto';
import { appendLog, logger } from './logger';

const WEBVIEW_PREFIX = 'diff2html-report.webview.';
const DIFFVIEW_PREFIX = 'diff2html-report.webview.diffview.';
const CHANGE_ITEM_PREFIX = 'diff2html-report.webview.changeitems.';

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

	context.subscriptions.push(logger);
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
					id: 'changeItem',
					label: '$(checklist) ' + localize('diff2html-report.command.generateChangeItemReport'),
					description: localize('diff2html-report.showMenu.changeItems.description'),
					detail: localize('diff2html-report.showMenu.changeItems.detail'),
				},
			];

			const picked = await vscode.window.showQuickPick(items, {
				title: localize('diff2html-report.showMenu.title'),
				placeHolder: localize('diff2html-report.showMenu.placeHolder'),
				ignoreFocusOut: true,
			});

			if (!picked) { return; }

			const command =
				picked.id === 'diff'
					? 'diff2html-report.generateDiffReport'
					: 'diff2html-report.generateChangeItemReport';

			await vscode.commands.executeCommand(command);
		})
	);
	// 在 SCM 提供者上注册命令
	context.subscriptions.push(
		vscode.commands.registerCommand('diff2html-report.generateDiffReport', async (uri?) => {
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

			const htmlContent = await vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				cancellable: true
			}, async (progress) => {
				progress.report({ message: localize('diff2html-report.progress.executingDiff') });

				const diffContent = await runGitDiffCommand(selectedRepoPath, [selectedBase.label, selectedCur.label, ...enableOptionsStr]);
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
				};
			});
			if (!htmlContent) {
				return;
			}

			const [totalAdded, totalDeleted] = await getLineCount(selectedRepoPath, selectedBase.label, selectedCur.label, enableOptionsStr);

			// 生成最终的webview html内容
			const webViewContext = {
				htmlContent: htmlContent.html,
				totalAdded,
				totalDeleted,
				labels: await getl18nWithPrefix(context.extensionUri, [WEBVIEW_PREFIX, DIFFVIEW_PREFIX]),
				showFooter: extensionConfig.get<boolean>('showFooter')
			};
			showVuePage(context, 'legacy-diff-preview.html', localize('diff2html-report.webview.diffview.title'),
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

			appendLog(`Command 'diff2html-report.generateDiffReport' executed.`);

		})
	);

	context.subscriptions.push(
		vscode.commands.registerCommand('diff2html-report.generateChangeItemReport', async (uri?) => {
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

			const webViewContext = await vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				cancellable: true
			}, async (progress) => {
				progress.report({ message: localize('diff2html-report.progress.executingDiff') });

				const diffContent = await runGitDiffCommand(selectedRepoPath, [selectedBase.label, selectedCur.label, ...enableOptionsStr]);
				if (!diffContent) {
					return;
				}

				const [totalAdded, totalDeleted] = await getLineCount(selectedRepoPath, selectedBase.label, selectedCur.label, enableOptionsStr);

				progress.report({ message: localize('diff2html-report.progress.analyzingSymbols') });

				const diffInfo = diff2html.parse(diffContent, { drawFileList: true, matching: 'lines', outputFormat: extensionConfig.get<string>('defaultViewType') as OutputFormatType });
				let changedFunctions: ChangedFileFunctions[];
				try {
					changedFunctions = await findChangedFunctions(
						selectedRepoPath,
						diffInfo,
						selectedBase.label,
						selectedCur.label,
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

				const labels = await getl18nWithPrefix(context.extensionUri, [WEBVIEW_PREFIX, CHANGE_ITEM_PREFIX]);

				const configs = {
					viewType: extensionConfig.get<string>('defaultViewType'),
					showFileListInChangeItemReport: extensionConfig.get<'All' | 'Selected' | 'None'>('showFileListInChangeItemReport'),
					showFooter: extensionConfig.get<boolean>('showFooter')
				};
				return { diffInfo, changedFunctions, labels, configs, totalAdded, totalDeleted };
			});

			if (!webViewContext) {
				return;
			}

			showVuePage(context, 'change-items-page.html', localize('diff2html-report.webview.changeitems.panelTitle'),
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

			appendLog(`Command 'diff2html-report.generateChangeItemReport' executed`);
		})
	);
}

async function selectTwoCommits(repoPath: string): Promise<{ base: vscode.QuickPickItem, current: vscode.QuickPickItem, options: string[] } | undefined> {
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
			detail: localize('diff2html-report.commitOption.detail.head')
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
			detail: commit.message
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
	webViewContext: any,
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
