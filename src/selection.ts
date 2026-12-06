import * as vscode from 'vscode';
import { localize } from 'vscode-nls-i18n';
import { execCmdAsync } from './scmHelper';
import path from 'path';


export interface RefInfo {
    commit: string;
    name: string;
    fullName: string;
    type: number;
    subject?: string;
}

export interface CommitSelection extends vscode.QuickPickItem {
    revision?: string;
    isCustom?: boolean;
}

/**
 * 获取 Git 引用信息
 * @param path 工作目录
 * @returns 引用信息数组
 */
export async function getGitRefs(path: string): Promise<RefInfo[]> {
    try {
        const { stdout } = await execCmdAsync(path, 'git', [
            'for-each-ref',
            '--format=%(refname)%00%(objectname)%00%(*objectname)%00%(subject)%00%(*subject)%00%(symref)',
            'refs/heads',
            'refs/remotes',
            'refs/tags'
        ], 'utf8');

        return stdout.split(/\r?\n/).filter(Boolean).flatMap(line => {
            const [fullName, objectName, peeledObjectName, subject, peeledSubject, symbolicRef] = line.split('\0');
            if (symbolicRef) {
                return [];
            }

            let name: string;
            let type: number;
            if (fullName.startsWith('refs/heads/')) {
                name = fullName.slice('refs/heads/'.length);
                type = 0;
            } else if (fullName.startsWith('refs/remotes/')) {
                name = fullName.slice('refs/remotes/'.length);
                type = 1;
            } else if (fullName.startsWith('refs/tags/')) {
                name = fullName.slice('refs/tags/'.length);
                type = 2;
            } else {
                return [];
            }

            return [{
                name,
                fullName,
                type,
                commit: peeledObjectName || objectName,
                subject: peeledSubject || subject
            }];
        });
    } catch (error) {
        const message = String(error);
        vscode.window.showErrorMessage(localize('diff2html-report.commandErrorText', message));
        throw error;
    }
}

export async function getRecentCommit(path: string, count: number) {
    try {
        const { stdout } = await execCmdAsync(path, 'git', [
            'log',
            `-n ${count}`,
            '--skip=1',
            '--format=%h%x00%s%x00%D'
        ], 'utf8');

        return stdout.split(/\r?\n/).filter(Boolean).flatMap(line => {
            const [hash, message, refs] = line.split('\0');
            return [{ hash, message, refs }];
        });
    } catch (error) {
        const message = String(error);
        vscode.window.showErrorMessage(localize('diff2html-report.commandErrorText', message));
        throw error;
    }
}

/**
 * 生成某个ref对应的选择项
 * @param ref git ref信息
 * @param description 描述
 * @returns 生成的vscode下拉选择项
 */
export function getSelection(ref: RefInfo, description: string): CommitSelection {
    const detail = ref.commit
        ? `${ref.subject || ''}${ref.subject ? ' ' : ''}(${ref.commit.slice(0, 8)})`
        : '';
    return {
        label: ref.name,
        description,
        detail,
        revision: ref.fullName
    };
};

/**
 * 弹出列表让用户选择一个提交
 * @param commits 选项列表
 * @param placeHolder 提示信息
 * @returns 用户选择的提交
 */
export async function selectCommit(commits: CommitSelection[], placeHolder: string): Promise<CommitSelection | undefined> {
    let selected = await vscode.window.showQuickPick(commits, {
        placeHolder: placeHolder,
        ignoreFocusOut: true,
    });

    if (!selected) {
        return;
    }

    if (selected.isCustom) {
        const userInput = await vscode.window.showInputBox({
            placeHolder: localize('diff2html-report.commitOption.label.inputPrompt'),
            prompt: localize('diff2html-report.commitOption.label.inputPrompt')
        });
        if (!userInput) {
            return;
        }
        selected = {
            label: userInput,
        };
    }
    return selected;
}

/**
 * 弹出列表让用户选择git diff参数
 * @param extensionConfig 插件设置
 * @returns 用户选择的git diff参数数组
 */
export async function selectDiffOptions(extensionConfig: vscode.WorkspaceConfiguration): Promise<string[]> {
    // 读取git diff默认配置
    const defaultDiffOptions = extensionConfig.get<Record<string, boolean>>('defaultDiffOptions') || {};
    // 选择git diff参数
    const options = [
        { label: '-b', description: localize('diff2html-report.commandOption.b'), picked: defaultDiffOptions['-b'] },
        { label: '-w', description: localize('diff2html-report.commandOption.w'), picked: defaultDiffOptions['-w'] },
        { label: '-M', description: localize('diff2html-report.commandOption.M'), picked: defaultDiffOptions['-M'] },
        { label: '-C', description: localize('diff2html-report.commandOption.C'), picked: defaultDiffOptions['-C'] },
    ];

    const enabledOptions = await vscode.window.showQuickPick(options, {
        canPickMany: true,
        placeHolder: localize('diff2html-report.commandOption.placeHolder'),
        ignoreFocusOut: true,
    });

    const enableOptionsStr = enabledOptions?.map(p => p.label) || [];
    const filter = extensionConfig.get<string[]>('filter');
    if (filter && filter.length > 0) {
        enableOptionsStr.push(...filter);
    }

    return enableOptionsStr;
}

export async function selectRepo(repos: string[]): Promise<string | undefined> {
    if (repos.length === 0) {
        vscode.window.showErrorMessage(localize('diff2html-report.selectRepo.errorNoGitRepo'));
        return;
    }
    if (repos.length === 1) {
        return repos[0];
    }

    const items = repos.map(repo => ({ label: path.basename(repo), detail: repo }));
    let selected = await vscode.window.showQuickPick(items, {
        placeHolder: localize('diff2html-report.selectRepo.placeHolder'),
        ignoreFocusOut: true,
    });

    if (!selected) {
        return;
    }
    return selected.detail;
}