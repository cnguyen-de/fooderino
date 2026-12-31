<script setup lang="ts">
const year = new Date().getFullYear();
</script>

<template>
  <footer id="footer" class="mx-auto max-w-5xl px-6">
    <div class="space-y-4 border-t py-8 text-sm text-muted-foreground">
      <p>Built with Nuxt, Vue, Dexie (IndexedDB), Supabase, Tailwind CSS and shadcn-vue.</p>
      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <p>&copy; {{ year }} May Solutions UG. All rights reserved.</p>
        <div class="flex gap-6">
          <a href="https://may-solutions.io" target="_blank" rel="noopener" class="hover:text-foreground"
            >may-solutions.io</a
          >
          <Sheet>
            <SheetTrigger class="hover:text-foreground">Imprint</SheetTrigger>
            <SheetContent side="bottom" :aria-describedby="undefined">
              <div class="mx-auto max-w-5xl space-y-4">
                <SheetHeader><SheetTitle class="text-left">Imprint</SheetTitle></SheetHeader>
                <div class="space-y-1 text-sm">
                  <p>May Solutions UG (haftungsbeschränkt)</p>
                  <p>Ella-Bergmann-Michel-Str. 3, 60438, Frankfurt am Main</p>
                  <p>Geschäftsführer: Minh Chi Nguyen</p>
                  <p>
                    <a href="mailto:contact@may-solutions.io" class="underline underline-offset-4"
                      >contact@may-solutions.io</a
                    >
                  </p>
                  <p>Registergericht Amtsgericht Frankfurt am Main HRB 135446</p>
                  <p>USt-IDnr: DE370068156</p>
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </div>
  </footer>
</template>
