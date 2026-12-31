<script setup lang="ts">
import AppDemo from '~/components/landing-page/AppDemo.vue';
</script>

<template>
  <section id="hero" class="mx-auto max-w-5xl px-6 pb-16 pt-10 md:pt-16">
    <AppDemo>
      <h1 class="text-4xl font-bold tracking-tight md:text-5xl">Your pantry, shopping and recipes, together</h1>
      <p class="mt-4 text-lg text-muted-foreground">
        See what’s at home, shop for what you need and cook from your household’s recipes. Works offline and syncs when
        you’re back online.
      </p>
      <Button as-child class="mt-6 h-11 px-6 text-base"><NuxtLink to="/login">Open Fooderino</NuxtLink></Button>
    </AppDemo>
  </section>
</template>
