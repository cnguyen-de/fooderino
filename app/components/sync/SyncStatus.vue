<script setup lang="ts">
import { Cloud, CloudOff, RefreshCw, TriangleAlert } from 'lucide-vue-next';

const { status, lastSyncedAt, checkMembership } = useSyncEngine();

const label = computed(() => {
  if (status.value === 'syncing') return 'Syncing…';
  if (status.value === 'offline') return 'Offline, changes are saved here';
  if (status.value === 'error') return 'Sync delayed, tap to retry';
  return lastSyncedAt.value
    ? `Synced ${new Date(lastSyncedAt.value).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
    : 'Synced';
});
</script>

<template>
  <button
    class="-my-2 flex flex-row items-center gap-2 py-2.5 text-xs text-muted-foreground"
    @click="checkMembership">
    <RefreshCw v-if="status === 'syncing'" class="size-4 animate-spin" />
    <CloudOff v-else-if="status === 'offline'" class="size-4" />
    <TriangleAlert v-else-if="status === 'error'" class="size-4 text-destructive" />
    <Cloud v-else class="size-4" />
    <span>{{ label }}</span>
  </button>
</template>
