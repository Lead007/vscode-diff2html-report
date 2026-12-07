<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Back, Download, View, Top } from '@element-plus/icons-vue';
import { LineType } from 'diff2html/lib/types';
import type { DiffBlock } from 'diff2html/lib/types';
import type { ChangedFileFunctions } from '../../../src/documentSymbols';
import DiffFile from './DiffFile.vue';
import type { ChangeItem, DiffReviewConfigs, DiffReviewLabels } from './types';
import { formatLabel, getViewTypeLabel, TotalLineCount } from '../shared';
import type { ReportBannerData, ReportMeta } from '../shared';
import DiffFileList from './DiffFileList.vue';
import MyHeader from '../MyHeader.vue';
import MyFooter from '../MyFooter.vue';
import ReportBanner from '../ReportBanner.vue';

const props = defineProps<{
	items: ChangeItem[];
	files: ChangedFileFunctions[];
	labels: DiffReviewLabels;
	initialDarkMode: boolean;
    configs: DiffReviewConfigs;
    reportMeta: ReportMeta;
}>();

const emit = defineEmits<{
	back: [];
	export: [darkMode: boolean];
}>();

const darkMode = ref(props.initialDarkMode);

const reportItems = computed(() => props.items.map(item => ({
	...item,
	entries: item.entries.map(entry => {
		const file = props.files.find(candidate => candidate.path === entry.filePath);
		if (!file) {
			return { filePath: entry.filePath, file: undefined };
		}

		const selectedFunctions = entry.functions ? [...entry.functions.values()] : undefined;
		const selectedFileLevelChanges = entry.fileLevelChanges ? [...entry.fileLevelChanges.values()] : undefined;
		// 既没有函数也没有文件级变更时表示整文件关联。
		const wholeFileSelected = !entry.functions && !entry.fileLevelChanges;
		return {
			filePath: entry.filePath,
			file: {
				...file,
				functions: selectedFunctions ?? (wholeFileSelected ? file.functions : []),
				nonFunctionDiffBlocks: selectedFileLevelChanges
					?? (wholeFileSelected ? file.nonFunctionDiffBlocks : []),
			},
		};
	}),
})));


const totalChanged = computed(() => {
	const result = new TotalLineCount();
	switch (props.configs.changeItemReportScope) {
		case 'all':
			props.files.forEach(item => result.push(item.diffInfo.addedLines, item.diffInfo.deletedLines));
			break;
		case 'selected': {
			// 既没有函数也没有文件级变更明细的条目表示整文件关联。
			const wholeFileSelectedPaths = new Set(props.items.flatMap(item =>
				item.entries
					.filter(entry => !entry.functions && !entry.fileLevelChanges)
					.map(entry => entry.filePath),
			));
			const countedFunctionIds = new Set<string>();
			const countedFileLevelChangeIds = new Set<string>();
			const addBlockLines = (block: DiffBlock) => {
				for (const line of block.lines) {
					if (line.type === LineType.INSERT) {
						result.push(1, 0);
					} else if (line.type === LineType.DELETE) {
						result.push(0, 1);
					}
				}
			};

			props.items.forEach(item => item.entries.forEach(entry => {
				// 整文件关联覆盖该文件的全部变更，其明细不重复统计。
				if (wholeFileSelectedPaths.has(entry.filePath)) {
					return;
				}
				// Map 的 key 即变更单元 ID，可直接用于跨更改项去重。
				entry.functions?.forEach((fn, functionId) => {
					if (countedFunctionIds.has(functionId)) {
						return;
					}
					countedFunctionIds.add(functionId);
					fn.diffBlocks.forEach(addBlockLines);
				});
				entry.fileLevelChanges?.forEach((block, changeId) => {
					if (countedFileLevelChangeIds.has(changeId)) {
						return;
					}
					countedFileLevelChangeIds.add(changeId);
					addBlockLines(block);
				});
			}));

			wholeFileSelectedPaths.forEach(filePath => {
				const file = props.files.find(candidate => candidate.path === filePath);
				if (file) {
					result.push(file.diffInfo.addedLines, file.diffInfo.deletedLines);
				}
			});
			break;
		}
		case 'none':
			break;
	}
	return result;
});

const reportDiffFiles = computed(() => {
	switch (props.configs.changeItemReportScope) {
		case 'all':
			return props.files.map(file => file.diffInfo);
		case 'selected': {
			const selectedPaths = new Set(props.items.flatMap(item => item.entries.map(entry => entry.filePath)));
			return props.files
				.filter(file => selectedPaths.has(file.path))
				.map(file => file.diffInfo);
		}
		case 'none':
			return [];
	}
});

const banner = computed<ReportBannerData>(() => {
	const scope = props.configs.changeItemReportScope;
	const metrics: ReportBannerData['metrics'] = [];
	if (scope !== 'none') {
		metrics.push(
			{ label: props.labels.reportMetricChangeItems, value: props.items.length },
			{ label: props.labels.reportMetricFiles, value: reportDiffFiles.value.length },
			{ label: props.labels.reportMetricAdded, value: totalChanged.value.addedLines, tone: 'added' },
			{ label: props.labels.reportMetricDeleted, value: totalChanged.value.deletedLines, tone: 'deleted' },
		);
	}

	const scopeLabel = scope === 'all'
		? props.labels.reportScopeAll
		: scope === 'selected'
			? props.labels.reportScopeSelected
			: props.labels.reportScopeNone;
	const note = scope === 'all'
		? props.labels.reportNoteAll
		: scope === 'selected'
			? props.labels.reportNoteSelected
			: props.labels.reportNoteNone;

	return {
		title: props.labels.reportTitle,
		tool: props.reportMeta.tool,
		meta: [
			{ label: props.labels.reportRepoName, value: props.reportMeta.repositoryName, tone: 'code' },
			{ label: props.labels.reportGeneratedAt, value: props.reportMeta.generatedAt, tone: 'neutral' },
			{ label: props.labels.reportRange, value: `${props.reportMeta.rangeFrom} → ${props.reportMeta.rangeTo}`, tone: 'code' },
			{ label: props.labels.reportViewMode, value: getViewTypeLabel(props.labels, props.configs.viewType), tone: 'neutral' },
			{ label: props.labels.reportScope, value: scopeLabel, tone: 'neutral' },
			{ label: props.labels.reportTool, value: props.reportMeta.tool, tone: 'code' },
		],
		metrics,
		note,
	};
});

function getChangeItemAnchorId(changeItemId: number): string {
	return `change-item-${changeItemId}`;
}

function syncTheme(): void {
	document.documentElement.classList.toggle('dark', darkMode.value);
}

watch(darkMode, syncTheme);
onMounted(syncTheme);
onBeforeUnmount(() => {
	document.documentElement.classList.toggle(
		'dark',
		document.body.classList.contains('vscode-dark'),
	);
});
</script>

<template>
	<div class="min-h-screen review-surface review-text-primary" :class="{ 'report-theme': true, dark: darkMode }">
		<MyHeader :title="props.labels.reportPreviewTitle" :subtitle="props.labels.reportPreviewDescription">
			<template #icon>
				<View />
			</template>
			<template #buttons>
				<div class="flex items-center gap-2 text-xs">
					<span class="review-text-muted">{{ darkMode ? props.labels.darkMode : props.labels.lightMode }}</span>
					<el-switch v-model="darkMode" :aria-label="props.labels.themeMode" />
				</div>
				<el-button class="!rounded-md" type="primary" :icon="Download"
					@click="emit('export', darkMode)">{{ props.labels.exportReport }}</el-button>
				<el-button class="!rounded-md" type="info" :icon="Back"
					@click="emit('back')">{{ props.labels.backToReview }}</el-button>
			</template>
		</MyHeader>

		<main id="report-content"
			class="report-theme mx-auto min-h-screen max-w-8xl p-4 review-surface review-text-primary md:p-8"
			:class="{ dark: darkMode }">
			<ReportBanner :data="banner" />

			<el-card class="mb-6">
				<template #header>
					<div class="d2h-file-list-header">
						<span class="d2h-file-list-title review-text-primary text-base">
							{{ props.labels.changeItems }}
						</span>
					</div>
				</template>
				<div class="d2h-file-list-wrapper d2h-light-color-scheme">
					<ol class="d2h-file-list">
						<li v-for="(item, index) in reportItems" :key="item.id" class="d2h-file-list-line flex-col items-stretch">
							<div class="flex min-w-0 items-start gap-3 py-1">
								<span
									class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-current review-surface-accent font-mono text-sm font-bold review-text-accent"
									aria-hidden="true">{{ index + 1 }}</span>

								<a :href="`#${getChangeItemAnchorId(item.id)}`"
									class="d2h-file-name cursor-pointer text-lg font-semibold review-text-primary hover:underline">
									{{ item.title }}
								</a>
							</div>
							<p v-if="item.description.trim().length"
								class="ml-10 mt-1 text-sm leading-normal review-text-muted [overflow-wrap:anywhere] whitespace-pre-wrap">
								{{ item.description }}
							</p>
						</li>
					</ol>
				</div>
			</el-card>

			<DiffFileList v-if="props.configs.changeItemReportScope !== 'none'"
				:diff-files="reportDiffFiles" :labels="props.labels" />

			<div class="mb-5">
				<h1 class="mb-2 text-2xl font-bold">{{ props.labels.changeDescription }}</h1>
			</div>
			<el-card v-for="(item, itemIndex) in reportItems" :key="item.id"
				:id="getChangeItemAnchorId(item.id)" class="report-preview-change-item mb-4 scroll-mt-4" shadow="never">
				<template #header>
					<div class="flex min-h-[34px] items-center justify-between gap-3">
						<span
							class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-current review-surface-accent font-mono text-sm font-bold review-text-accent"
							aria-hidden="true">{{ itemIndex + 1 }}</span>
						<strong class="min-w-0 flex-1 text-base [overflow-wrap:anywhere]">{{ item.title }}</strong>
						<el-tag round>{{ formatLabel(props.labels.changeItemCount, String(item.entries.length)) }}</el-tag>
					</div>
				</template>
				<p v-if="item.description.trim().length !== 0"
					class="mb-4 text-sm leading-normal whitespace-pre-wrap [overflow-wrap:anywhere]">{{ item.description }}</p>

				<template v-for="entry in item.entries" :key="entry.filePath">
					<DiffFile v-if="entry.file" :item="entry.file" :labels="props.labels" :view-type="props.configs.viewType" display-only />
					<el-card v-else class="mb-4" shadow="never">
						<template #header>
							<strong class="text-sm [overflow-wrap:anywhere]">{{ entry.filePath }}</strong>
						</template>
						<div class="text-xs review-text-muted">{{ props.labels.reportDiffUnavailable }}</div>
					</el-card>
				</template>
			</el-card>

			<MyFooter v-if="props.configs.showFooter" :labels="props.labels" :footer-text="props.reportMeta.tool"/>
		</main>

		<el-backtop :right="50" :bottom="100" class="review-backtop">
			<el-icon class="text-2xl">
				<Top />
			</el-icon>
		</el-backtop>
	</div>
</template>
