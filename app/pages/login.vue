<script setup>
const user = useSupabaseUser();
const { auth } = useSupabaseClient();

const redirectTo = `${useRuntimeConfig().public.baseUrl}/confirm`;

// /confirm finishes a join started from a share link before opening Home.
watch(user, () => {
  if (user.value) navigateTo('/confirm');
});
</script>

<template>
  <div class="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 p-6">
    <div class="space-y-2 text-center">
      <p
        class="bg-gradient-to-r from-red-600 to-amber-500 bg-clip-text text-3xl font-extrabold tracking-tight text-transparent dark:from-orange-400 dark:to-amber-300">
        FOODERINO<span class="text-primary">.</span>
      </p>
      <h1 class="text-sm text-muted-foreground">Sign in to your household’s groceries and recipes.</h1>
    </div>
    <div class="space-y-2">
      <Button
        v-for="{ provider, name } in [
          { provider: 'google', name: 'Google' },
          { provider: 'github', name: 'GitHub' }
        ]"
        :key="provider"
        variant="outline"
        class="h-11 w-full rounded-xl text-base"
        @click="auth.signInWithOAuth({ provider, options: { redirectTo } })"
        >Continue with {{ name }}</Button
      >
    </div>
  </div>
</template>
