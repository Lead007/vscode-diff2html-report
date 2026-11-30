<script setup lang="ts">
import { computed } from 'vue';
import type { ReportBannerData, ReportBannerMetric } from './shared';

const props = defineProps<{
	data: ReportBannerData;
}>();

const tonePrefix: Record<NonNullable<ReportBannerMetric['tone']>, string> = {
	neutral: '',
	added: '+',
	deleted: '-',
};
const toneStyle: Record<NonNullable<ReportBannerMetric['tone']>, Record<string, string>> = {
	neutral: { color: 'var(--review-foreground)' },
	added: { color: 'var(--review-success-foreground)' },
	deleted: { color: 'var(--review-danger-foreground)' },
};

const metricCount = computed(() => Math.max(props.data.metrics.length, 1));
const metricSpan = computed(() => Math.floor(24 / metricCount.value));
const metricXs = computed(() => (metricCount.value === 1 ? 24 : 12));
</script>

<template>
	<section class="review-surface-subtle review-border mb-6 rounded-xl border p-5 shadow-md">
		<h1 class="mt-3 grid grid-cols-[1fr_auto_1fr] items-center text-2xl font-bold">
			<span
				class="review-surface-accent review-text-accent flex h-7 w-7 justify-self-start items-center justify-center rounded-md border border-current font-mono text-xs"
				aria-hidden="true" :title="props.data.tool">D2H</span>
			<span class="text-center">{{ props.data.title }}</span>
			<span aria-hidden="true"></span>
		</h1>

		<el-descriptions :column="2" border>
			<el-descriptions-item v-for="item in props.data.meta" :key="item.label" :label="item.label">
				<code v-if="item.tone === 'code'"
					class="review-surface-subtle review-text-primary review-border rounded border px-1.5 py-0.5 font-mono text-sm">
					{{ item.value }}
				</code>
				<span v-else>{{ item.value }}</span>
			</el-descriptions-item>
		</el-descriptions>

		<el-row :gutter="16" class="mt-4">
			<el-col v-for="metric in props.data.metrics" :key="metric.label"
				:xs="metricXs" :sm="metricSpan" :md="metricSpan" class="mb-3 sm:mb-0 text-center">
				<el-statistic :value="metric.value" :prefix="tonePrefix[metric.tone ?? 'neutral']"
					:value-style="toneStyle[metric.tone ?? 'neutral']">
					<template #prefix>
						<span v-if="metric.tone == 'added'" class="review-text-added">+</span>
						<span v-else-if="metric.tone == 'deleted'" class="review-text-deleted">-</span>
				</template>
				</el-statistic>
				<div class="mt-2 text-xs review-text-muted">{{ metric.label }}</div>
			</el-col>
		</el-row>

		<p v-if="props.data.note" class="review-border mt-5 border-l-2 pl-2 text-xs leading-normal review-text-muted">
			* {{ props.data.note }}
		</p>
	</section>
</template>