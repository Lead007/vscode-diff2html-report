<script setup lang="ts">
import FileIcon from './FileIcon.vue';
import { DiffFile } from 'diff2html/lib/types';
import { DiffReviewLabels, getDiffFileDisplayPath, getDiffFileId } from './types';
import { formatLabel } from '../shared';
import { filenameDiff } from 'diff2html/lib/render-utils.js';


const props = defineProps<{
    diffFiles: DiffFile[],
    labels: DiffReviewLabels,
    selectionCounts?: Map<string, { selected: number; total: number }>,
    showFileDiffTitle?: boolean,
    linkable?: boolean
}>();

const emit = defineEmits<{
    'scrollToDiffFile': [filePath: string]
}>();

function getSelectionCount(file: DiffFile): string | undefined {
    const count = props.selectionCounts?.get(getDiffFileDisplayPath(file));
    return count
        ? `${count.selected}/${count.total}`
        : undefined;
}
function getSelectionCountLabel(file: DiffFile): string {
    return formatLabel(props.labels.changeItemSelectionCount, String(getSelectionCount(file)));
}
function getSelectionCountClass(file: DiffFile): string {
    const count = props.selectionCounts?.get(getDiffFileDisplayPath(file));
    if (!count || count.selected === 0) return 'review-text-danger';
    if (count.selected === count.total) return 'review-text-added';
    return 'review-text-warning';
}
</script>


<template>
    <el-card class="mb-6">
        <template #header>
            <div class="d2h-file-list-header">
                <span class="d2h-file-list-title review-text-primary text-base">
                    {{ formatLabel(props.labels.filesChanged, String(props.diffFiles.length)) }}
                </span>
            </div>
        </template>
        <div class="d2h-file-list-wrapper d2h-light-color-scheme">
            <ol class="d2h-file-list">
                <li v-for="file in props.diffFiles" :key="getDiffFileDisplayPath(file)" class="d2h-file-list-line">
                    <span class="d2h-file-name-wrapper">
                        <FileIcon :file :labels="props.labels" />
                        <a v-if="props.linkable" :href="`#${getDiffFileId(getDiffFileDisplayPath(file))}`"
                            :title="props.showFileDiffTitle ? props.labels.showFileDiff : undefined"
                            class="d2h-file-name cursor-pointer hover:underline"
                            @click.prevent="emit('scrollToDiffFile', getDiffFileDisplayPath(file))">
                            {{ filenameDiff(file) }}
                        </a>
                        <span v-else class="d2h-file-name">{{ filenameDiff(file) }}</span>
                        <span class="ml-auto grid shrink-0 items-center gap-2"
                            :class="props.selectionCounts ? 'grid-cols-[4rem_2rem]' : 'grid-cols-[4rem]'">
                            <span class="d2h-file-stats !ml-0 w-full justify-end">
                                <span class="d2h-lines-added">+{{ file.addedLines }}</span>
                                <span class="d2h-lines-deleted">-{{ file.deletedLines }}</span>
                            </span>
                            <span v-if="props.linkable && getSelectionCount(file)" class="w-8 text-xs text-center"
                                :class="getSelectionCountClass(file)"
                                :title="getSelectionCountLabel(file)"
                                :aria-label="getSelectionCountLabel(file)">
                                {{ getSelectionCount(file) }}
                            </span>
                        </span>
                    </span>
                </li>
            </ol>
        </div>
    </el-card>
</template>