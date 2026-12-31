<script setup lang="ts">
import PageSection from '~/components/landing-page/PageSection.vue';

const uses = [
  {
    title: 'Check what’s at home',
    text: 'See stock grouped by place, from fridge to freezer. Check “Use soon” for items near their best-before date and find your most-used items in Quick picks.'
  },
  {
    title: 'Make your shopping list',
    text: 'Keep your list grouped by store. Add suggestions based on your purchase rhythm or pick from items that ran out.'
  },
  {
    title: 'Pick up and unpack',
    text: 'Tick off what you pick up to move it into your bag. Unpack into a storage place at home. Items with a shelf life get a best-before date.'
  },
  {
    title: 'Cook and keep a history',
    text: 'Save household recipes with ingredients linked to pantry items. Use Cook Today to record a dish and deduct its ingredients from stock. Look back at meals in cooking history.'
  }
];
</script>

<template>
  <PageSection id="usage" title="Everyday use">
    <dl class="grid gap-8 sm:grid-cols-2">
      <div v-for="{ title, text } in uses" :key="title">
        <dt class="font-semibold">{{ title }}</dt>
        <dd class="mt-1 text-muted-foreground">{{ text }}</dd>
      </div>
    </dl>
  </PageSection>
</template>
