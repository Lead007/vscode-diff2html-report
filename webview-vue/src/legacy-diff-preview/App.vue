<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Download, Top, View } from '@element-plus/icons-vue';
import type { LegacyDiffPreviewData } from './types';
import { getExportStyles, getViewTypeLabel, sendExport } from '../shared';
import type { ReportBannerData } from '../shared';
import { ElMessage } from 'element-plus';
import MyHeader from '../MyHeader.vue';
import MyFooter from '../MyFooter.vue';
import ReportBanner from '../ReportBanner.vue';

const props = defineProps<LegacyDiffPreviewData>();

let initialDarkMode = document.body.classList.contains('vscode-dark');
const darkMode = ref(initialDarkMode);

const banner = computed<ReportBannerData>(() => {
	return {
		title: props.labels.header,
		tool: props.reportMeta.tool,
		meta: [
			{ label: props.labels.reportRepoName, value: props.reportMeta.repositoryName, tone: 'code' },
			{ label: props.labels.reportGeneratedAt, value: props.reportMeta.generatedAt, tone: 'neutral' },
			{ label: props.labels.reportRange, value: `${props.reportMeta.rangeFrom} → ${props.reportMeta.rangeTo}`, tone: 'code' },
			{ label: props.labels.reportViewMode, value: getViewTypeLabel(props.labels, props.reportMeta.viewType), tone: 'neutral' },
			{ label: props.labels.reportScope, value: props.labels.reportScopeAll, tone: 'neutral' },
			{ label: props.labels.reportTool, value: props.reportMeta.tool, tone: 'code' },
		],
		metrics: [
			{ label: props.labels.reportMetricFiles, value: props.reportMeta.fileCount },
			{ label: props.labels.reportMetricAdded, value: props.totalAdded, tone: 'added' },
			{ label: props.labels.reportMetricDeleted, value: props.totalDeleted, tone: 'deleted' },
		],
		note: props.labels.reportNoteAll,
	};
});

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

/**
 * @brief 导出当前完整 Diff 预览。
 */
function exportHtml(): void {
	const reportContent = document.getElementById('diff-content');
	if (!reportContent) {
		ElMessage.error(props.labels.reportExportUnavailable);
		return;
	}

	try {
		sendExport({
			title: props.labels.header,
			styles: getExportStyles(),
			htmlContent: reportContent.outerHTML,
			darkMode: darkMode.value,
		}, 'diff-report');
	} catch (error) {
		console.error('Failed to export the diff report.', error);
		ElMessage.error(`${props.labels.reportExportUnavailable} ${String(error)}`);
	}
}
</script>

<template>
	<div class="min-h-screen review-surface review-text-primary" :class="{ 'report-theme': true, dark: darkMode }">
		<MyHeader :title="props.labels.header" :subtitle="props.labels.title">
			<template #icon>
				<View />
			</template>
			<template #buttons>
				<div class="flex items-center gap-2 text-xs">
					<span class="review-text-muted">{{ darkMode ? props.labels.darkMode : props.labels.lightMode
						}}</span>
					<el-switch v-model="darkMode" :aria-label="props.labels.themeMode" />
				</div>
				<el-button class="!rounded-md" type="primary" :icon="Download" @click="exportHtml">{{ props.labels.exportReport }}</el-button>
			</template>
		</MyHeader>

		<main id="diff-content" class="report-theme mx-auto min-h-screen max-w-8xl p-4 review-surface review-text-primary md:p-8">
			<ReportBanner :data="banner" />

			<div class="legacy-diff-content" v-html="props.htmlContent"></div>

			<MyFooter v-if="props.showFooter" :labels="props.labels" :footer-text="props.reportMeta.tool"/>
		</main>

		<el-backtop :right="50" :bottom="100" class="review-backtop">
			<el-icon class="text-2xl">
				<Top />
			</el-icon>
		</el-backtop>

	</div>
</template>
