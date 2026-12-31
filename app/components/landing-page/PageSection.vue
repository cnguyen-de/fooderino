<script setup lang="ts">
/** A section of the homepage: its name on the left, what it holds on the right. */
defineProps<{ id: string; title: string }>();
</script>
<template>
  <section :id="id" :aria-labelledby="`${id}-title`" class="mx-auto max-w-5xl scroll-mt-14 px-6">
    <div class="grid gap-8 border-t py-16 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-12">
      <h2 :id="`${id}-title`" class="text-2xl font-bold tracking-tight">{{ title }}</h2>
      <slot />
    </div>
  </section>
</template>
