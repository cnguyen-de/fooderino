<script setup lang="ts">
import PageSection from '~/components/landing-page/PageSection.vue';

const features = [
  {
    title: 'One household pantry',
    text: 'Share your pantry, shopping list and recipes. Join by QR code and see each other’s changes live when online.'
  },
  {
    title: 'Works offline',
    text: 'Every tap updates your device at once, even offline. Changes sync when you are back online.'
  },
  {
    title: 'Seasons',
    text: 'See which fruits and vegetables are good this month, in season in Germany or well imported, and what’s coming next. In-season items come first in shopping suggestions.'
  },
  {
    title: 'See who changed what',
    text: 'Check household activity or the history of one item, including changes waiting to sync.'
  },
  {
    title: 'Find items by any name',
    text: 'Give items alternate names and search by any of them. Search matches with or without accents.'
  },
  {
    title: 'Export and import',
    text: 'Export your household’s items and recipes as JSON, or import them from a Fooderino export in Settings.'
  }
];
</script>

<template>
  <PageSection id="features" title="Features">
    <dl class="grid gap-8 sm:grid-cols-2">
      <div v-for="{ title, text } in features" :key="title">
        <dt class="font-semibold">{{ title }}</dt>
        <dd class="mt-1 text-muted-foreground">{{ text }}</dd>
      </div>
    </dl>
  </PageSection>
</template>
