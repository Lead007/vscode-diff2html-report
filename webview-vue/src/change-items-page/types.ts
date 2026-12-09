import { LineType } from 'diff2html/lib/types';
import type { DiffBlock, DiffFile } from 'diff2html/lib/types';
import type { ChangedFileFunctions, ChangedFileLevelDiffBlock, ChangedFunction } from '../../../src/documentSymbols';
import type { SharedLabels, ReportMeta } from '../shared';
import { ExportContent, ExportData } from '../../../src/htmlTemplate';

function getLineNumber(value: unknown): number | undefined {
	if (Array.isArray(value) && typeof value[0] === 'number') {
		return value[0];
	}
	if (typeof value === 'object' && value !== null && 'line' in value) {
		const line = value.line;
		return typeof line === 'number' ? line : undefined;
	}
	return undefined;
}

export function getRangeStartLine(range: unknown): number | undefined {
	if (Array.isArray(range)) {
		return getLineNumber(range[0]);
	}
	if (typeof range === 'object' && range !== null && 'start' in range) {
		return getLineNumber(range.start);
	}
	return undefined;
}

export function getDiffFileId(filePath: string): string {
	return `diff-file-${encodeURIComponent(filePath)}`;
}

/**
 * 返回文件在报告中的展示路径。
 * 删除文件在 diff2html 中的 newName 是 `/dev/null`，需要回退到 oldName，
 * 否则文件列表、锚点和选中计数会指向一个不存在的文件。
 */
export function getDiffFileDisplayPath(file: DiffFile): string {
	return file.isDeleted || !file.newName || file.newName.includes('dev/null')
		? file.oldName
		: file.newName;
}

export function getChangedFunctionId(filePath: string, fn: ChangedFunction, fallbackIndex: number): string {
	return JSON.stringify([
		filePath,
		fn.kind,
		fn.name,
		fn.detail,
		fn.symbolKind,
		getRangeStartLine(fn.newRange) ?? getRangeStartLine(fn.oldRange) ?? fallbackIndex,
	]);
}

export function getFileBlockLine(block: DiffBlock): number {
	const newLines = block.lines.flatMap(line =>
		line.type === LineType.INSERT && line.newNumber !== undefined ? [line.newNumber] : []
	);
	const oldLines = block.lines.flatMap(line =>
		line.type === LineType.DELETE && line.oldNumber !== undefined ? [line.oldNumber] : []
	);
	return newLines.length > 0
		? Math.min(...newLines)
		: oldLines.length > 0
			? Math.min(...oldLines)
			: Math.min(block.oldStartLine, block.newStartLine);
}

export function getFileLevelChangeId(filePath: string, block: DiffBlock, fallbackIndex: number): string {
	return JSON.stringify([
		filePath,
		'file-level',
		getFileBlockLine(block),
		fallbackIndex,
	]);
}

export interface DiffReviewData {
	diffInfo: DiffFile[];
	changedFunctions: ChangedFileFunctions[];
	labels: DiffReviewLabels;
	configs: DiffReviewConfigs;
	reportMeta: ReportMeta;
}

export interface DiffReviewLabels extends SharedLabels {
	title: string;
	appTitle: string;
	panelTitle: string;
	subtitle: string;
	clearChanges: string;
	previewHtml: string;
	reportPreviewTitle: string;
	reportPreviewDescription: string;
	backToReview: string;
	reportTitle: string;
	reportDiffUnavailable: string;
	pageTitle: string;
	pageDescription: string;
	filesChanged: string;
	fileSymbols: string;
	selectFileToView: string;
	selectSymbolsHint: string;
	updateSelectionHint: string;
	selectedCount: string;
	changeItemCount: string;
	backToTopFiles: string;
	backToTopChangeItems: string;
	changeItems: string;
	changeItemsDescription: string;
	addChangeItem: string;
	changeTitle: string;
	changeDescription: string;
	titlePlaceholder: string;
	descriptionPlaceholder: string;
	relatedFilesAndSymbols: string;
	selectSymbolHint: string;
	addedChangeItems: string;
	emptyChangeItems: string;
	editChangeItem: string;
	finishEditing: string;
	deleteChangeItem: string;
	removeFile: string;
	deleteChangeItemConfirmation: string;
	confirm: string;
	cancel: string;
	saveAndSwitch: string;
	discardAndSwitch: string;
	switchEditingItemConfirmation: string;
	clearConfirmationTitle: string;
	clearChangeItemsConfirmation: string;
	fillTitleAndDescription: string;
	selectRelatedEntry: string;
	associateEntry: string;
	changeItemAdded: string;
	noChangeItemsToClear: string;
	added: string;
	deleted: string;
	changed: string;
	renamed: string;
	selectAllSymbolsInFile: string;
	selectFile: string;
	showFileDiff: string;
	selectSymbol: string;
	selectedInChangeItems: string;
	notSelectedInChangeItems: string;
	selectFileLevelChange: string;
	fileTooBig: string;
	fileIsBinary: string;
	fileWithoutChanges: string;
	fileSymbolError: string;
	fileLevelChanges: string;
	changeItemSelectionCount: string;
}

export interface DiffReviewConfigs {
	viewType: 'line-by-line' | 'side-by-side';
	changeItemReportScope: 'all' | 'selected' | 'none';
	showFooter: boolean;
}

export interface ChangeEntry {
	filePath: string;
	functions?: Map<string, ChangedFunction>;
	fileLevelChanges?: Map<string, ChangedFileLevelDiffBlock>;
}

export interface ChangeItem {
	id: number;
	title: string;
	description: string;
	entries: ChangeEntry[];
}
