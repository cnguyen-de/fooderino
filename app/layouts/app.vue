<script setup lang="ts">
import HouseholdGate from '~/components/pantry/HouseholdGate.vue';
import PantryNotices from '~/components/pantry/PantryNotices.vue';
import { ChefHat, History, House, Leaf, CloudOff, Megaphone, Settings, ShoppingBasket, Users } from 'lucide-vue-next';
const hydrated = useState<boolean>('sync-hydrated', () => false);
const route = useRoute();
const hasDock = computed(() => route.name === 'home' || route.name === 'shop');
const active = (path: string) => route.path === path || route.path.startsWith(path + '/');
const { status } = useSyncEngine();
useRecurring();
const page = ref<HTMLElement | null>(null);
useTabSwipe(page);
/** Shown on every page, because a change made now reaches the others only later. */
const delayed = computed(() =>
  status.value === 'offline'
    ? 'Offline. Changes are saved on this device.'
    : status.value === 'error'
      ? 'Sync is delayed. Changes are saved on this device.'
      : null
);
const TITLES: Record<string, string> = {
  '/home': 'At home',
  '/shop': 'Shopping',
  '/cook': 'Cook',
  '/cook/recipes': 'Recipes',
  '/cook/history': 'Meals',
  '/seasons': 'Seasons',
  '/logs': 'Activity',
  '/household': 'Household',
  '/changelog': 'What’s new',
  '/settings': 'Settings'
};
useHead({
  title: () => {
    const path = Object.keys(TITLES).findLast(active);
    return path ? `${TITLES[path]} · Fooderino` : 'Fooderino';
  }
});
const gated = computed(() => ['/home', '/shop', '/household', '/logs', '/cook', '/seasons'].some(active));
const viewport = ref<{ height: string; top: string }>();
onMounted(() => {
  const visible = window.visualViewport;
  if (!visible) return;
  const resize = () => {
    viewport.value =
      visible.scale === 1 ? { height: `min(100dvh, ${visible.height}px)`, top: `${visible.offsetTop}px` } : undefined;
  };
  resize();
  visible.addEventListener('resize', resize);
  visible.addEventListener('scroll', resize);
  onBeforeUnmount(() => {
    visible.removeEventListener('resize', resize);
    visible.removeEventListener('scroll', resize);
  });
});
</script>
<template>
  <div
    class="mx-auto max-w-xl overflow-x-clip bg-background text-foreground sm:border-x"
    :class="hasDock ? 'fixed inset-x-0 top-0 flex h-dvh flex-col' : 'min-h-dvh'"
    :style="hasDock ? viewport : undefined">
    <header class="app-header sticky top-0 z-20 shrink-0 space-y-1 border-b bg-background/90 px-3 py-2 backdrop-blur-xl">
      <div class="flex items-center justify-between">
        <NuxtLink
          to="/home"
          class="shrink-0 bg-gradient-to-r from-red-600 to-amber-500 bg-clip-text text-lg font-extrabold tracking-tight text-transparent dark:from-orange-400 dark:to-amber-300"
          >FOODERINO<span class="text-primary">.</span></NuxtLink
        >
        <nav aria-label="Household and more" class="flex min-w-0 items-center">
          <NuxtLink
            v-if="delayed"
            to="/settings"
            role="status"
            :aria-label="delayed"
            :title="delayed"
            class="flex size-9 items-center justify-center rounded-md text-orange-700 dark:text-orange-300"
            ><CloudOff class="size-4" aria-hidden="true"
          /></NuxtLink>
          <NuxtLink
            v-for="link in [
              { path: '/household', name: 'Household', icon: Users },
              { path: '/seasons', name: 'Seasons', icon: Leaf },
              { path: '/logs', name: 'Activity log', icon: History },
              { path: '/changelog', name: 'What’s new', icon: Megaphone },
              { path: '/settings', name: 'Settings', icon: Settings }
            ]"
            :key="link.path"
            :to="link.path"
            :aria-label="link.name"
            :title="link.name"
            class="flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary"
            :aria-current="route.path === link.path ? 'page' : undefined"
            ><component :is="link.icon" class="size-4" aria-hidden="true"
          /></NuxtLink>
        </nav>
      </div>
      <nav aria-label="Main navigation" class="grid grid-cols-3 gap-1 rounded-lg bg-muted p-0.5">
        <NuxtLink
          v-for="tab in [
            { path: '/home', name: 'Home', icon: House },
            { path: '/shop', name: 'Shopping', icon: ShoppingBasket },
            { path: '/cook', name: 'Cook', icon: ChefHat }
          ]"
          :key="tab.path"
          :to="tab.path"
          :aria-current="active(tab.path) ? 'page' : undefined"
          class="flex items-center justify-center gap-1.5 rounded-md px-1 py-2 text-sm font-medium transition-colors"
          :class="
            active(tab.path) ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground'
          "
          ><component :is="tab.icon" class="size-4 shrink-0" aria-hidden="true" />{{ tab.name }}</NuxtLink
        >
      </nav>
    </header>
    <main
      ref="page"
      class="app-page"
      :class="hasDock ? 'flex min-h-0 flex-1 flex-col overflow-y-auto' : 'pb-[calc(4rem+env(safe-area-inset-bottom))]'">
      <p v-if="!hydrated" class="p-4" role="status">Loading your household…</p>
      <HouseholdGate v-else-if="gated"><slot /></HouseholdGate>
      <slot v-else />
    </main>
    <PantryNotices v-if="hydrated" />
  </div>
</template>
