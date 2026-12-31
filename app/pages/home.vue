<script setup lang="ts">
import CookTab from '~/components/tabs/CookTab.vue';
import HomeTab from '~/components/tabs/HomeTab.vue';
import ShopTab from '~/components/tabs/ShopTab.vue';
import { TAB_PATHS, tabOf, tidyPath } from '~~/utils/tab-swipe';

// One record and one key for all of them, so moving between tabs never rebuilds the page. A parameter and not
// aliases: the router takes aliases of a record for the same place and drops the navigation.
definePageMeta({ key: 'tabs', path: '/:tab(home|shop|cook|cook/recipes|cook/history)' });

const route = useRoute();
const active = computed(() => tabOf(route.path));
/** The tab on screen. It runs ahead of the route while a swipe pulls the next one in. */
const shown = ref(active.value ?? 0);
/** Tabs built so far: the first one at once, the others when the app has a moment. */
const built = reactive(new Set([shown.value]));
/** Cook opens on the page it was left on. */
const cookPath = ref(active.value === 2 ? tidyPath(route.path) : '/cook');
const pager = ref<HTMLElement | null>(null);

const { slideTo } = useTabSlide(pager, {
  shown,
  active,
  async show(tab) {
    built.add(tab);
    shown.value = tab;
    await nextTick();
  },
  open: (tab) => navigateTo(tab === 2 ? cookPath.value : TAB_PATHS[tab])
});
watch(
  () => route.path,
  (path) => {
    const tab = tabOf(path);
    if (tab === null) return;
    if (tab === 2) cookPath.value = tidyPath(path);
    if (tab !== shown.value) void slideTo(tab);
  }
);

let later: ReturnType<typeof setTimeout> | undefined;
onMounted(() => {
  later = setTimeout(() => TAB_PATHS.forEach((_, tab) => built.add(tab)), 300);
});
onBeforeUnmount(() => clearTimeout(later));
</script>
<template>
  <NuxtLayout name="app">
    <div ref="pager" class="tab-pager relative min-h-0 flex-1 overflow-hidden bg-background">
      <!-- Hidden by visibility, which keeps layout and scroll position, so showing a tab is only a repaint. -->
      <div
        v-for="(_, tab) in TAB_PATHS"
        :key="tab"
        class="absolute inset-0 flex flex-col"
        :class="tab !== shown && 'invisible'"
        :inert="tab !== shown">
        <template v-if="built.has(tab)">
          <HomeTab v-if="tab === 0" :active="active === 0" />
          <ShopTab v-else-if="tab === 1" :active="active === 1" />
          <CookTab v-else :path="cookPath" />
        </template>
      </div>
    </div>
  </NuxtLayout>
</template>
