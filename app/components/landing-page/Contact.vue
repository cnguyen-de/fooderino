<script setup lang="ts">
import PageSection from '~/components/landing-page/PageSection.vue';

const EMAIL = 'contact+fooderino@may-solutions.io';
</script>

<template>
  <PageSection id="contact" title="Contact">
    <p class="text-muted-foreground">
      Send a question, report a problem or suggest a change:
      <a :href="`mailto:${EMAIL}`" class="break-words text-foreground underline underline-offset-4">{{ EMAIL }}</a>
    </p>
  </PageSection>
</template>
