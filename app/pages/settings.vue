<script setup lang="ts">
import { LogOut } from 'lucide-vue-next';
import ToggleTheme from '../components/landing-page/ToggleTheme.vue';

const supabase = useSupabaseClient();
const user = useSupabaseUser();
const logout = async () => {
  await supabase.auth.signOut();
  window.location.reload();
};
const HEADING = 'text-[11px] font-semibold uppercase tracking-widest text-muted-foreground';
</script>
<template>
  <NuxtLayout name="app">
    <div class="space-y-5 p-3">
      <div class="flex items-center justify-between gap-2">
        <h1 class="text-xl font-semibold tracking-tight">Settings<span class="text-primary">.</span></h1>
        <SyncStatus />
      </div>
      <section class="space-y-1">
        <h2 :class="HEADING">Account</h2>
        <div class="flex items-center gap-3 rounded-xl border bg-card p-3">
          <Avatar class="size-10 shrink-0">
            <AvatarImage v-if="user?.user_metadata.picture" :src="user.user_metadata.picture" alt="" />
            <AvatarFallback>{{
              user?.user_metadata.name
                ?.split(' ')
                .map((n: string) => n[0])
                .join('')
            }}</AvatarFallback>
          </Avatar>
          <div class="min-w-0 flex-1 text-sm">
            <p class="truncate font-medium">{{ user?.user_metadata?.name }}</p>
            <p class="truncate text-xs text-muted-foreground">{{ user?.email }}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            class="shrink-0 gap-1.5 text-destructive hover:text-destructive"
            @click="logout()"
            ><LogOut class="size-4" aria-hidden="true" />Log out</Button
          >
        </div>
      </section>
      <section class="space-y-1">
        <h2 :class="HEADING">Appearance</h2>
        <div class="flex h-12 items-center justify-between gap-2 rounded-xl border bg-card pl-3 pr-1.5 text-sm">
          <h3 class="font-medium">Theme</h3>
          <div><ToggleTheme /></div>
        </div>
      </section>
      <section class="space-y-1">
        <h2 :class="HEADING">Data</h2>
        <p class="pb-1 text-xs text-muted-foreground">
          Everything is stored on this device and synced to your account.
        </p>
        <DataSection />
      </section>
    </div>
  </NuxtLayout>
</template>
