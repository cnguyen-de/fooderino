<script setup lang="ts">
/** The Cook page to show: Today, Recipes or History. */
const props = defineProps<{ path: string }>();
const pane = ref<HTMLElement | null>(null);
watch(
  () => props.path,
  () => pane.value?.scrollTo({ top: 0 }),
  { flush: 'post' }
);
</script>
<template>
  <div ref="pane" class="min-h-0 flex-1 overflow-y-auto pb-[calc(4rem+env(safe-area-inset-bottom))]">
    <CookNav :path="path" />
    <RecipeList v-if="path === '/cook/recipes'" />
    <MealHistory v-else-if="path === '/cook/history'" />
    <CookToday v-else />
  </div>
</template>
