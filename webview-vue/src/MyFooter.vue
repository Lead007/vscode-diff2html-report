<script setup lang="ts">
import { formatLabel, SharedLabels } from './shared';

const props = defineProps<{
    labels: SharedLabels;
    footerText: string;
}>();

</script>

<template>
    <footer class="text-center text-sm">
        {{ formatLabel(props.labels.footerText, props.footerText) }}
        <a href="https://marketplace.visualstudio.com/items?itemName=Lead007.diff2html-report" target="_blank"
            rel="noopener noreferrer" class="review-text-accent">{{ props.labels.footerPage }}</a>
        &nbsp;
        <a href="https://github.com/Lead007/vscode-diff2html-report" target="_blank" rel="noopener noreferrer"
            class="review-text-accent">{{ props.labels.footerRepo }}</a>
    </footer>

</template>
