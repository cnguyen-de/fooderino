<script setup lang="ts">
import { ChevronDown } from 'lucide-vue-next';
import type { Component } from 'vue';
/** One line of an item's details: its value at a glance, its fields once opened. */
defineProps<{ icon: Component; label: string; value?: string; empty?: string; alert?: boolean }>();
const open = defineModel<boolean>('open', { required: true });
</script>
<template>
  <Collapsible v-model:open="open">
    <CollapsibleTrigger class="flex h-11 w-full items-center gap-2.5 px-3 text-left text-sm">
      <component :is="icon" class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span class="shrink-0 font-medium">{{ label }}</span>
      <span
        class="min-w-0 flex-1 truncate text-right"
        :class="alert ? 'font-medium text-orange-700 dark:text-orange-300' : 'text-muted-foreground'"
        >{{ value || empty }}</span
      >
      <ChevronDown
        class="size-4 shrink-0 text-muted-foreground transition-transform"
        :class="open && 'rotate-180'"
        aria-hidden="true" />
    </CollapsibleTrigger>
    <CollapsibleContent
      ><div class="px-3 pb-3 pt-1"><slot /></div
    ></CollapsibleContent>
  </Collapsible>
</template>
