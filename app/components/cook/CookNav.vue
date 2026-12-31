<script setup lang="ts">
/** Defaults to the page's own path. The Cook tab passes its own, as it also stays loaded beside other tabs. */
const props = defineProps<{ path?: string }>();
const route = useRoute();
const current = computed(() => props.path ?? route.path);
const tabs = [
  { path: '/cook', name: 'Today' },
  { path: '/cook/recipes', name: 'Recipes' },
  { path: '/cook/history', name: 'History' }
];
const active = (path: string) =>
  path === '/cook' ? current.value === '/cook' : current.value === path || current.value.startsWith(path + '/');
</script>
<template>
  <nav aria-label="Cook" class="grid grid-cols-3 border-b">
    <NuxtLink
      v-for="tab in tabs"
      :key="tab.path"
      :to="tab.path"
      :aria-current="active(tab.path) ? 'page' : undefined"
      class="relative py-2.5 text-center text-sm font-medium transition-colors after:absolute after:inset-x-0 after:-bottom-px after:h-0.5"
      :class="
        active(tab.path)
          ? 'text-primary after:bg-primary'
          : 'text-muted-foreground hover:text-foreground'
      "
      >{{ tab.name }}</NuxtLink
    >
  </nav>
</template>
