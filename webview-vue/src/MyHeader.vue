<script setup lang="ts">

const props = defineProps<{
    title: string;
    subtitle: string;

}>();
</script>

<template>
    <header class="sticky top-0 z-[100] flex items-center justify-between border-b review-border bg-[var(--review-surface)] px-4 py-3 shadow-md">
        <div class="flex items-center gap-3">
            <div class="review-app-icon flex items-center justify-center w-10 h-10 rounded-lg">
                <el-icon class="text-xl">
                    <slot name="icon"></slot>
                </el-icon>
            </div>
            <div class="flex flex-col">
                <strong class="text-base font-semibold review-text-primary">{{ props.title }}</strong>
                <div class="text-sm review-text-muted">{{ props.subtitle }}</div>
            </div>
        </div>
        <div class="flex items-center gap-3">
            <slot name="buttons"></slot>
        </div>
    </header>

</template>