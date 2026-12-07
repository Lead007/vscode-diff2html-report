<script setup lang="ts">
import { computed } from 'vue';
import type { ChangeEntry, DiffReviewLabels } from './types';
import { getFileBlockLine } from './types';
import { Close } from '@element-plus/icons-vue';

const props = defineProps<{
    entries: ChangeEntry[];
    canEdit: boolean;
    labels: DiffReviewLabels;
}>();
const emit = defineEmits<{
    'selectFile': [filePath: string];
    'removeEntry': [filePath: string];
    'removeFunction': [filePath: string, functionId: string];
    'removeFileLevelChange': [filePath: string, changeId: string];
}>();

function selectFile(filePath: string): void {
    emit('selectFile', filePath);
}

interface EntryTreeNode {
    id: string;
    label: string;
    isFunction?: boolean;
    isFileLevelChange?: boolean;
    children?: EntryTreeNode[];
}
const treeNodesForEntries = computed(() => {
    return props.entries.map(entry => {
        // Set → 数组，生成子节点
        const functionNodes: EntryTreeNode[] = entry.functions
            ? Array.from(entry.functions).map(([fnId, fn]) => ({
                id: fnId, // 保证唯一
                label: fn.name,
                isFunction: true,
                parent: entry.filePath,
            }))
            : []
        const fileLevelChangeNodes: EntryTreeNode[] = entry.fileLevelChanges
            ? Array.from(entry.fileLevelChanges).map(([changeId, block]) => ({
                id: changeId,
                label: `${props.labels.fileLevelChanges} · L${getFileBlockLine(block)}`,
                isFileLevelChange: true,
                parent: entry.filePath,
            }))
            : []
        const childNodes = [...functionNodes, ...fileLevelChangeNodes];

        return {
            id: entry.filePath,
            label: entry.filePath,
            children: childNodes.length > 0 ? childNodes : undefined,
        }
    });
});

const treeProps = {
    children: 'children',
    label: 'label',
};
</script>

<template>
    <el-tree :data="treeNodesForEntries" :props="treeProps" node-key="id" default-expand-all>
        <template #default="{ data }">
            <!-- 第二级：函数 -->
            <el-tag v-if="data.isFunction" type="primary" effect="light" :closable="props.canEdit" class="mx-1"
                :aria-label="data.label"
                :title="data.label"
                @close="emit('removeFunction', data.parent, data.id)">
                {{ data.label }}
            </el-tag>

            <!-- 第二级：文件级变更 -->
            <el-tag v-else-if="data.isFileLevelChange" type="info" effect="plain" :closable="props.canEdit" class="mx-1"
                :aria-label="data.label"
                :title="data.label"
                @close="emit('removeFileLevelChange', data.parent, data.id)">
                {{ data.label }}
            </el-tag>

            <!-- 第一级：文件路径 -->
            <div v-else class="flex flex-1 items-center justify-between min-w-0 pr-2">
                <!-- 左边：文本 -->
                <el-dropdown trigger="contextmenu" @command="selectFile" @contextmenu.prevent>
                    <span class="truncate border-l-[3px] border-[var(--review-accent-foreground)] pl-2 font-semibold review-text-primary" :title="data.label">
                        {{ data.label }}
                    </span>
                    <template #dropdown>
                        <el-dropdown-menu>
                            <el-dropdown-item :command="data.id">
                                {{ props.labels.showFileDiff }}
                            </el-dropdown-item>
                        </el-dropdown-menu>
                    </template>
                </el-dropdown>

                <!-- 右边：关闭按钮（text 类型） -->
                <el-button v-if="props.canEdit" type="text" size="small" :icon="Close" class="ml-auto flex-shrink-0"
                    :aria-label="props.labels.removeFile"
                    :title="props.labels.removeFile"
                    @click="emit('removeEntry', data.id)" />
            </div>
        </template>
    </el-tree>
</template>