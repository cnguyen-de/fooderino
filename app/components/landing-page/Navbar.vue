<script lang="ts" setup>
import { Menu } from 'lucide-vue-next';
import ToggleTheme from '~/components/landing-page/ToggleTheme.vue';

const links = [
  { href: '#features', label: 'Features' },
  { href: '#usage', label: 'Everyday use' },
  { href: '#contact', label: 'Contact' }
];
const isOpen = ref(false);
</script>

<template>
  <header class="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-xl">
    <div class="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
      <a
        href="/"
        class="bg-gradient-to-r from-red-600 to-amber-500 bg-clip-text text-lg font-extrabold tracking-tight text-transparent dark:from-orange-400 dark:to-amber-300"
        >FOODERINO<span class="text-primary">.</span></a
      >
      <div class="-mr-3 flex items-center">
        <nav aria-label="On this page" class="hidden md:flex">
          <Button v-for="{ href, label } in links" :key="href" as-child variant="ghost" size="sm">
            <a :href="href">{{ label }}</a>
          </Button>
        </nav>
        <div class="hidden md:block"><ToggleTheme /></div>
        <Button as-child variant="ghost" size="sm"><NuxtLink to="/login">Log in</NuxtLink></Button>
        <Sheet v-model:open="isOpen">
          <SheetTrigger as-child>
            <Button variant="ghost" size="icon" class="md:hidden" aria-label="Menu"><Menu class="size-5" /></Button>
          </SheetTrigger>
          <SheetContent side="right" class="flex flex-col gap-4" :aria-describedby="undefined">
            <SheetHeader><SheetTitle class="text-left">Menu</SheetTitle></SheetHeader>
            <nav aria-label="On this page" class="-mx-3 flex flex-col">
              <Button
                v-for="{ href, label } in links"
                :key="href"
                as-child
                variant="ghost"
                class="h-11 justify-start px-3 text-base">
                <a :href="href" @click="isOpen = false">{{ label }}</a>
              </Button>
              <div class="flex h-11 items-center justify-between border-t pl-3 text-base font-medium">
                Theme
                <div><ToggleTheme /></div>
              </div>
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </div>
  </header>
</template>
