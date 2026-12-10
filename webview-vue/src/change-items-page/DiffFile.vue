<script setup lang="ts">
import { computed } from 'vue';
import { getFileIcon } from 'diff2html/lib/render-utils';
import '@vscode/codicons/dist/codicon.css';
import type { DiffBlock } from 'diff2html/lib/types';
import type { ChangedFileFunctions, ChangedFileLevelDiffBlock, ChangedFunction } from '../../../src/documentSymbols';
import { alignDiffLines } from '../../../src/diffUtils';
import type { DiffBlockParsed } from '../../../src/diffUtils';
import type { ChangeKind } from '../../../src/diffUtils';
import DiffLineByLine from './DiffLineByLine.vue';
import { getChangedFunctionId, getFileBlockLine, getFileLevelChangeId, getRangeStartLine } from './types';
import type { ChangeEntry, DiffReviewLabels } from './types';
import DiffSideBySide from './DiffSideBySide.vue';
import { formatLabel } from '../shared';

const props = defineProps<{
    item: ChangedFileFunctions;
    entry?: ChangeEntry;
    labels: DiffReviewLabels;
    displayOnly?: boolean;
    selectedChangeIds?: ReadonlySet<string>;
    viewType: 'line-by-line' | 'side-by-side';
}>();
const emit = defineEmits<{
    'update:selectedFunctionIds': [ids: string[], selected: boolean];
    'update:selectedFileLevelChangeIds': [ids: string[], selected: boolean];
    'update:selectedPath': [selected: boolean];
}>();
const tag = computed(() => getFileIcon(props.item.diffInfo));
const functions = computed(() => props.item.functions ?? []);
const nonFunctionDiffBlocks = computed(() => props.item.nonFunctionDiffBlocks ?? []);

const alignedDiffBlockCache = new WeakMap<DiffBlock, DiffBlockParsed[]>();
const alignedDiffLinesCache = new WeakMap<DiffBlock[], DiffBlockParsed[]>();

function getAlignedDiffBlock(block: DiffBlock): DiffBlockParsed[] {
    let alignedBlock = alignedDiffBlockCache.get(block);
    if (!alignedBlock) {
        alignedBlock = alignDiffLines([block]);
        alignedDiffBlockCache.set(block, alignedBlock);
    }
    return alignedBlock;
}

function getAlignedDiffLines(blocks: DiffBlock[]): DiffBlockParsed[] {
    const cachedLines = alignedDiffLinesCache.get(blocks);
    if (cachedLines) return cachedLines;

    const result = blocks.flatMap(getAlignedDiffBlock);
    alignedDiffLinesCache.set(blocks, result);
    return result;
}

type DisplayItem =
    | { type: 'function'; key: string; line: number; fn: ChangedFunction; functionIndex: number }
    | { type: 'file'; key: string; line: number; block: ChangedFileLevelDiffBlock; blockId: string };

const fileLevelChangeIds = computed(() =>
    nonFunctionDiffBlocks.value.map((block, index) => getFileLevelChangeId(props.item.path, block, index)),
);

function getFunctionBadge(kind: ChangeKind) {
    switch (kind) {
        case 'added':
            return { class: 'review-text-added', text: props.labels.added };
        case 'deleted':
            return { class: 'review-text-deleted', text: props.labels.deleted };
        case 'modified':
            return { class: 'review-text-accent', text: props.labels.changed };
    }
}

function getFileLevelBadges(block: ChangedFileLevelDiffBlock) {
    const badges = [getFunctionBadge(block.kind)];
    if (tag.value === 'file-renamed') {
        badges.push({ class: 'review-text-accent', text: props.labels.renamed });
    }
    return badges;
}

const symbolIconMap: Record<number, string> = {
    0: 'symbol-file',
    1: 'symbol-module',
    2: 'symbol-namespace',
    3: 'symbol-package',
    4: 'symbol-class',
    5: 'symbol-method',
    6: 'symbol-property',
    7: 'symbol-field',
    8: 'symbol-constructor',
    9: 'symbol-enum',
    10: 'symbol-interface',
    11: 'symbol-function',
    12: 'symbol-variable',
    13: 'symbol-constant',
    14: 'symbol-string',
    15: 'symbol-numeric',
    16: 'symbol-boolean',
    17: 'symbol-array',
    18: 'symbol-object',
    19: 'symbol-key',
    20: 'symbol-null',
    21: 'symbol-enum-member',
    22: 'symbol-structure',
    23: 'symbol-event',
    24: 'symbol-operator',
    25: 'symbol-type-parameter',
};

function getCodiconClass(kind: number): string {
    const iconName = symbolIconMap[kind] || 'symbol-misc';
    return `codicon codicon-${iconName}`;
}

const displayItems = computed<DisplayItem[]>(() => [
    ...nonFunctionDiffBlocks.value.map((block, index) => {
        const blockId = getFileLevelChangeId(props.item.path, block, index);
        return {
            type: 'file' as const,
            key: blockId,
            line: getFileBlockLine(block),
            block,
            blockId,
        };
    }),
    ...functions.value.map((fn, index) => ({
        type: 'function' as const,
        key: `function:${getChangedFunctionId(props.item.path, fn, index)}`,
        line: (getRangeStartLine(fn.newRange) ?? getRangeStartLine(fn.oldRange) ?? 0) + 1,
        fn,
        functionIndex: index,
    })),
].sort((left, right) => left.line - right.line));

const allItemsSelected = computed(() =>
    (functions.value.length > 0 || fileLevelChangeIds.value.length > 0) &&
    functions.value.every((fn, index) => props.entry?.functions?.has(getChangedFunctionId(props.item.path, fn, index))) &&
    fileLevelChangeIds.value.every(id => props.entry?.fileLevelChanges?.has(id)),
);
const someItemsSelected = computed(() =>
    functions.value.some((fn, index) => props.entry?.functions?.has(getChangedFunctionId(props.item.path, fn, index))) ||
    fileLevelChangeIds.value.some(id => props.entry?.fileLevelChanges?.has(id)),
);

function toggleFileSelection(selected: boolean): void {
    const functionIds = functions.value.map((fn, index) => getChangedFunctionId(props.item.path, fn, index));
    if (functionIds.length === 0 && fileLevelChangeIds.value.length === 0) {
        emit('update:selectedPath', selected);
        return;
    }
    if (functionIds.length > 0) {
        emit('update:selectedFunctionIds', functionIds, selected);
    }
    if (fileLevelChangeIds.value.length > 0) {
        emit('update:selectedFileLevelChangeIds', [...fileLevelChangeIds.value], selected);
    }
}

function toggleFunctionSelection(fn: ChangedFunction, functionIndex: number, selected: boolean): void {
    const id = getChangedFunctionId(props.item.path, fn, functionIndex);
    emit('update:selectedFunctionIds', [id], selected);
}

function isChangeSelectedInChangeItems(id: string): boolean {
    return props.selectedChangeIds?.has(id) ?? false;
}

function getChangeSelectionLabel(id: string): string {
    return isChangeSelectedInChangeItems(id)
        ? props.labels.selectedInChangeItems
        : props.labels.notSelectedInChangeItems;
}

function toggleFileLevelChangeSelection(blockId: string, selected: boolean): void {
    emit('update:selectedFileLevelChangeIds', [blockId], selected);
}

</script>
<template>
    <el-card :class="props.displayOnly ? 'mb-4' : 'mb-12'" :body-style="{ padding: '0' }" shadow="never">
        <template #header>
            <div class="flex items-center text-sm font-semibold review-text-primary">
                <span class="flex min-w-0 flex-1 items-center">
                    <svg aria-hidden="true" class="mr-2 h-4 w-3 shrink-0 fill-current" height="16" version="1.1"
                        viewBox="0 0 12 16" width="12">
                        <path
                            d="M6 5H2v-1h4v1zM2 8h7v-1H2v1z m0 2h7v-1H2v1z m0 2h7v-1H2v1z m10-7.5v9.5c0 0.55-0.45 1-1 1H1c-0.55 0-1-0.45-1-1V2c0-0.55 0.45-1 1-1h7.5l3.5 3.5z m-1 0.5L8 2H1v12h10V5z">
                        </path>
                    </svg>
                    <span class="min-w-0 truncate" :title="props.item.path">{{ props.item.path }}</span>
                    <span v-if="tag === 'file-added'" class="d2h-tag d2h-added d2h-added-tag shrink-0 whitespace-nowrap">{{ props.labels.added }}</span>
                    <span v-else-if="tag === 'file-changed'" class="d2h-tag d2h-changed d2h-changed-tag shrink-0 whitespace-nowrap">{{ props.labels.changed }}</span>
                    <span v-else-if="tag === 'file-deleted'" class="d2h-tag d2h-deleted d2h-deleted-tag shrink-0 whitespace-nowrap">{{ props.labels.deleted }}</span>
                    <span v-else class="d2h-tag d2h-moved d2h-moved-tag shrink-0 whitespace-nowrap">{{ props.labels.renamed }}</span>
                </span>
                <span class="ml-auto shrink-0 review-text-added font-medium">+{{ props.item.diffInfo.addedLines }}</span>
                <span class="ml-3 shrink-0 review-text-deleted font-medium">-{{ props.item.diffInfo.deletedLines }}</span>
                <el-checkbox v-if="!props.displayOnly && (functions.length > 0 || nonFunctionDiffBlocks.length > 0)" class="ml-3 shrink-0" :model-value="allItemsSelected"
                    :indeterminate="someItemsSelected && !allItemsSelected" :title="formatLabel(props.labels.selectAllSymbolsInFile, props.item.path)"
                    :aria-label="formatLabel(props.labels.selectAllSymbolsInFile, props.item.path)" @change="toggleFileSelection($event === true)" />
                <el-checkbox v-else-if="!props.displayOnly" class="ml-3 shrink-0" :model-value="props.entry?.filePath == props.item.path"
                    :title="formatLabel(props.labels.selectFile, props.item.path)"
                    :aria-label="formatLabel(props.labels.selectFile, props.item.path)" @change="toggleFileSelection($event === true)" />
            </div>
        </template>
        <div class="d2h-file-diff">
            <div class="d2h-code-wrapper">
                <!--文件过大-->
               <div v-if="props.item.diffInfo.isTooBig"
                    class="flex items-center gap-2 border-b review-border review-surface-subtle px-4 py-2 text-xs font-semibold uppercase tracking-wide review-text-muted">
                    <span
                        class="flex h-5 w-5 shrink-0 items-center justify-center rounded review-surface-raised font-mono text-xs font-bold review-text-muted"
                        aria-hidden="true">#</span>
                    <span>{{ props.labels.fileTooBig }}</span>
                </div>
                <!--二进制文件-->
                <div v-if="props.item.diffInfo.isBinary" class="review-file-status review-file-status--info" role="status">
                    <span class="review-file-status__icon" aria-hidden="true">B</span>
                    <span>{{ props.labels.fileIsBinary }}</span>
                </div>
                <!--无差异-->
                <div v-if="props.item.diffInfo.blocks.length === 0" class="review-file-status review-file-status--neutral" role="status">
                    <span class="review-file-status__icon" aria-hidden="true">—</span>
                    <span>{{ props.labels.fileWithoutChanges }}</span>
                </div>
                <!--有差异但无法解析出函数，则直接渲染差异内容-->
                <div v-else-if="functions.length === 0 && nonFunctionDiffBlocks.length === 0">
                    <div v-if="props.item.error && !props.displayOnly" class="review-file-status review-file-status--error" role="status">
                        <span class="review-file-status__icon" aria-hidden="true">!</span>
                        <span>{{ props.item.error }}</span>
                    </div>
                    <DiffLineByLine v-if="props.viewType === 'line-by-line'" :item="getAlignedDiffLines(props.item.diffInfo.blocks)" />
                    <DiffSideBySide v-else :item="getAlignedDiffLines(props.item.diffInfo.blocks)" />
                </div>
                <!--有差异且解析出函数，则渲染函数列表-->
                <div v-else>
                    <div v-if="!props.item.symbolProviderAvailable && !props.displayOnly" class="review-file-status review-file-status--error" role="status">
                        <span class="review-file-status__icon" aria-hidden="true">!</span>
                        <span>{{ props.labels.fileSymbolError }}</span>
                    </div>
                    <template v-for="displayItem in displayItems" :key="displayItem.key">
                        <template v-if="displayItem.type === 'file'">
                            <div
                                class="flex items-center gap-2 border-b review-border review-surface-subtle px-4 py-2 text-xs font-semibold uppercase tracking-wide review-text-muted">
                                <span
                                    class="flex h-5 w-5 shrink-0 items-center justify-center rounded review-surface-raised font-mono text-xs font-bold review-text-muted"
                                    aria-hidden="true">#</span>
                                <span class="min-w-0 flex-1 truncate">{{ props.labels.fileLevelChanges }}</span>
                                <span v-for="badge in getFileLevelBadges(displayItem.block)" :key="badge.text"
                                    :class="badge.class"
                                    class="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                                    {{ badge.text }}
                                </span>
                                <span v-if="!props.displayOnly"
                                    class="inline-flex h-5 w-5 shrink-0 items-center justify-center text-sm"
                                    role="img"
                                    :title="getChangeSelectionLabel(displayItem.blockId)"
                                    :aria-label="getChangeSelectionLabel(displayItem.blockId)"
                                    :class="isChangeSelectedInChangeItems(displayItem.blockId) ? 'review-text-added' : 'review-text-muted'">
                                    <span aria-hidden="true"
                                        :class="isChangeSelectedInChangeItems(displayItem.blockId) ? 'codicon codicon-check' : 'codicon codicon-circle-outline'" />
                                </span>
                                <el-checkbox v-if="!props.displayOnly" class="ml-2 shrink-0"
                                    :model-value="props.entry?.fileLevelChanges?.has(displayItem.blockId)"
                                    :title="formatLabel(props.labels.selectFileLevelChange, String(displayItem.line))"
                                    :aria-label="formatLabel(props.labels.selectFileLevelChange, String(displayItem.line))"
                                    @change="toggleFileLevelChangeSelection(displayItem.blockId, $event === true)" />
                            </div>
                            <DiffLineByLine v-if="props.viewType === 'line-by-line'" :item="getAlignedDiffBlock(displayItem.block)" />
                            <DiffSideBySide v-else :item="getAlignedDiffBlock(displayItem.block)" />
                        </template>
                        <template v-else>
                            <div
                                class="flex items-center gap-2 border-b review-border review-function-header px-4 py-2.5">
                                <span
                                    class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md review-text-accent"
                                    aria-hidden="true">
                                    <span :class="getCodiconClass(displayItem.fn.symbolKind)" class="text-base" />
                                </span>
                                <span class="flex min-w-0 flex-1 items-baseline gap-2">
                                    <span class="truncate font-mono text-sm font-semibold review-text-primary"
                                        :title="displayItem.fn.name">{{ displayItem.fn.name }}</span>
                                    <span v-if="displayItem.fn.detail"
                                        class="min-w-0 truncate text-xs font-normal review-text-muted"
                                        :title="displayItem.fn.detail">{{ displayItem.fn.detail }}</span>
                                </span>
                                <span v-for="badge in [getFunctionBadge(displayItem.fn.kind)]" :key="badge.text"
                                    :class="badge.class"
                                    class="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                                    {{ badge.text }}
                                </span>
                                <span v-if="!props.displayOnly"
                                    class="inline-flex h-5 w-5 shrink-0 items-center justify-center text-sm"
                                    role="img"
                                    :title="getChangeSelectionLabel(getChangedFunctionId(props.item.path, displayItem.fn, displayItem.functionIndex))"
                                    :aria-label="getChangeSelectionLabel(getChangedFunctionId(props.item.path, displayItem.fn, displayItem.functionIndex))"
                                    :class="isChangeSelectedInChangeItems(getChangedFunctionId(props.item.path, displayItem.fn, displayItem.functionIndex)) ? 'review-text-added' : 'review-text-muted'">
                                    <span aria-hidden="true"
                                        :class="isChangeSelectedInChangeItems(getChangedFunctionId(props.item.path, displayItem.fn, displayItem.functionIndex)) ? 'codicon codicon-check' : 'codicon codicon-circle-outline'" />
                                </span>
                                <el-checkbox v-if="!props.displayOnly" class="ml-2 shrink-0"
                                    :model-value="props.entry?.functions?.has(getChangedFunctionId(props.item.path, displayItem.fn, displayItem.functionIndex))"
                                    :title="formatLabel(props.labels.selectSymbol, displayItem.fn.name)"
                                    :aria-label="formatLabel(props.labels.selectSymbol, displayItem.fn.name)"
                                    @change="toggleFunctionSelection(displayItem.fn, displayItem.functionIndex, $event === true)" />
                            </div>
                            <DiffLineByLine v-if="props.viewType === 'line-by-line'" :item="getAlignedDiffLines(displayItem.fn.diffBlocks ?? [])" />
                            <DiffSideBySide v-else :item="getAlignedDiffLines(displayItem.fn.diffBlocks ?? [])" />
                        </template>
                    </template>
                </div>

            </div>
        </div>
    </el-card>
</template>