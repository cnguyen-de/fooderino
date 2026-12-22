<script setup lang="ts">
import { CHANGELOG } from '~~/utils/changelog';
const SECTIONS = [
  { key: 'added', label: 'New' },
  { key: 'improved', label: 'Improved' },
  { key: 'fixed', label: 'Fixed' }
] as const;
/** Noon, so no time zone moves it to another day. */
const day = (date: string) =>
  new Date(`${date}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
</script>
<template>
  <NuxtLayout name="app">
    <div class="space-y-6 p-3">
      <h1 class="text-xl font-semibold tracking-tight">What’s new<span class="text-primary">.</span></h1>
      <article v-for="release in CHANGELOG" :key="release.date" class="space-y-4">
        <h2 class="text-sm font-semibold">
          <time :datetime="release.date">{{ day(release.date) }}</time>
        </h2>
        <template v-for="{ key, label } in SECTIONS" :key="key">
          <section v-if="release[key]?.length" class="space-y-1">
            <h3 class="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{{ label }}</h3>
            <ul class="divide-y rounded-xl border bg-card">
              <li v-for="change in release[key]" :key="change.title" class="space-y-0.5 px-3 py-2.5 text-sm">
                <p class="font-medium">{{ change.title }}</p>
                <p class="text-muted-foreground">{{ change.text }}</p>
              </li>
            </ul>
          </section>
        </template>
      </article>
    </div>
  </NuxtLayout>
</template>
