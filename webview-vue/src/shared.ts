import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import 'diff2html/bundles/css/diff2html.min.css';
import 'virtual:uno.css';
import './review-theme.css';
import { LegacyDiffPreviewData } from './legacy-diff-preview/types';
import type { ExportContent, ExportData } from '../../src/htmlTemplate';
import { DiffReviewData } from './change-items-page/types';

export interface SharedLabels {
    [key: string]: string;

    themeMode: string;
    lightMode: string;
    darkMode: string;
    exportReport: string;
	reportExportUnavailable: string;
    lineCountContent: string;
    footerText: string;
    footerPage: string;
    footerRepo: string;

    reportRepoName: string;
    reportGeneratedAt: string;
    reportRange: string;
    reportViewMode: string;
    reportScope: string;
    reportTool: string;
    reportScopeAll: string;
    reportScopeSelected: string;
    reportScopeNone: string;
    reportViewLineByLine: string;
    reportViewSideBySide: string;
    reportMetricChangeItems: string;
    reportMetricFiles: string;
    reportMetricAdded: string;
    reportMetricDeleted: string;
    reportNoteAll: string;
    reportNoteSelected: string;
    reportNoteNone: string;
}

/**
 * @brief 扩展宿主注入的报告元信息，两个报告页面共用。
 */
export interface ReportMeta {
    repositoryName: string;
    rangeFrom: string;
    rangeTo: string;
    generatedAt: string;
    tool: string;
    viewType: 'line-by-line' | 'side-by-side';
    fileCount: number;
}

export interface ReportBannerMetaItem {
    label: string;
    value: string;
    tone: 'neutral' | 'code';
}

export interface ReportBannerMetric {
    label: string;
    value: number;
    tone?: 'neutral' | 'added' | 'deleted';
}

export interface ReportBannerData {
    title: string;
    tool: string;
    meta: ReportBannerMetaItem[];
    metrics: ReportBannerMetric[];
    note?: string;
}

export function getViewTypeLabel(labels: SharedLabels, viewType: string): string {
    return viewType === 'line-by-line' ? labels.reportViewLineByLine : labels.reportViewSideBySide;
}

export class TotalLineCount {
    addedLines: number = 0;
    deletedLines: number = 0;

    push(added: number, deleted: number) {
        this.addedLines += added;
        this.deletedLines += deleted;
    }
}

export function formatLabel(template: string, ...values: string[]): string {
    return template.replace(/\{(\d+)\}/g, (_match, index: string) => values[Number(index)] ?? '');
}

export function getExportStyles(): string {
    const isVsCodeWebview = typeof window.acquireVsCodeApi === 'function';
    const reportStylesheets = Array.from(document.styleSheets).filter(stylesheet => {
        if (isVsCodeWebview) {
            // Webview 的扩展资源可能与页面 origin 不同，不能用浏览器模式的同源条件过滤。
            return true;
        }

        const owner = stylesheet.ownerNode;
        return Boolean(
            stylesheet.href
            && owner instanceof HTMLLinkElement
            && owner.relList.contains('stylesheet')
            && new URL(stylesheet.href).origin === window.location.origin,
        );
    });

    return reportStylesheets
        .flatMap(stylesheet => {
            try {
                return Array.from(stylesheet.cssRules);
            } catch (error) {
                if (error instanceof DOMException && error.name === 'SecurityError') {
                    // 单张跨域样式表不可读时跳过它，避免阻断其余报告样式的导出。
                    console.warn('Skipped a stylesheet that cannot be read due to browser security restrictions.', stylesheet.href);
                    return [];
                }
                throw error;
            }
        })
        .filter(rule => !rule.cssText.startsWith('@layer vscode-default'))
        .map(rule => rule.cssText)
        .join('\n');
}

let vscodeApi: ReturnType<NonNullable<Window['acquireVsCodeApi']>> | undefined;
let vscodeApiResolved = false;

/**
 * @brief 根据当前宿主环境导出报告。
 * @details Webview 通过消息交给扩展保存；普通浏览器则下载独立 HTML 文件。
 * @param content 已渲染报告的标题、样式和 HTML 内容。
 * @param fileName 浏览器下载文件使用的基础文件名。
 */
export function sendExport(content: ExportContent, fileName: string): void {
    if (!vscodeApiResolved) {
        // VS Code API 在一个 Webview 生命周期内只能获取一次，因此缓存获取结果。
        vscodeApi = window.acquireVsCodeApi?.();
        vscodeApiResolved = true;
    }

    if (vscodeApi) {
        vscodeApi.postMessage({ type: 'exportReport', content });
        return;
    }

    // 普通浏览器没有扩展宿主，直接组合为独立 HTML 并触发下载。
    const title = content.title.replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    })[character] ?? character);
    const documentHtml = `<!DOCTYPE html><html${content.darkMode ? ' class="dark"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>${content.styles}</style></head><body><div>${content.htmlContent}</div></body></html>`;
    const blobUrl = URL.createObjectURL(new Blob([documentHtml], { type: 'text/html;charset=utf-8' }));
    const link = document.createElement('a');
    const date = new Date().toLocaleDateString().replace(/[\\/]/g, '-');
    link.href = blobUrl;
    link.download = `${fileName}-${date}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

declare global {
    interface Window {
        __DIFF_REVIEW_DATA__?: DiffReviewData;
        __LEGACY_DIFF_PREVIEW_DATA__?: LegacyDiffPreviewData;
        acquireVsCodeApi?: () => {
            postMessage(
                message: ExportData
            ): void;
        };
    }
}