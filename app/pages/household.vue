<script setup lang="ts">
import { Copy, LogOut, QrCode, Share2 } from 'lucide-vue-next';
import QRCode from 'qrcode';
import { toast } from 'vue-sonner';
const household = useHousehold();
const { state } = household;
const user = useSupabaseUser();
/** You first, then everyone else in their usual order. */
const members = computed(() => {
  if (state.value.kind !== 'member') return [];
  const isYou = (id: string | null) => id !== null && id === user.value?.id;
  return state.value.members
    .map((member) => ({ ...member, you: isYou(member.user_id) }))
    .sort((a, b) => Number(b.you) - Number(a.you));
});
const qr = ref('');
const url = ref('');
const expires = ref('');
const busy = ref(false);
const leaving = ref(false);
async function share() {
  busy.value = true;
  try {
    const code = await household.share();
    url.value = code.url;
    expires.value = code.expiresAt;
    qr.value = await QRCode.toDataURL(code.url);
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Could not share household.');
  } finally {
    busy.value = false;
  }
}
async function leave() {
  busy.value = true;
  try {
    await household.leave();
    await navigateTo('/home');
  } catch (e) {
    toast.error(household.error.value ?? (e instanceof Error ? e.message : 'Could not leave household.'));
  } finally {
    busy.value = false;
  }
}
const canSend = typeof navigator !== 'undefined' && !!navigator.share;
/** Hands the link to the phone's own share sheet. */
async function send() {
  try {
    await navigator.share({ title: 'Join my household on Fooderino', url: url.value });
  } catch (e) {
    if ((e as Error)?.name !== 'AbortError') await copy();
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(url.value);
    toast('Link copied');
  } catch {
    toast.error('Could not copy. Select the link below.');
  }
}
</script>
<template>
  <NuxtLayout name="app"
    ><section v-if="state.kind === 'member'" class="space-y-5 p-3">
      <h1 class="text-xl font-semibold tracking-tight">
        {{ state.household.name }}<span class="text-primary">.</span>
      </h1>
      <div class="space-y-1">
        <h2 class="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Members</h2>
        <ul class="divide-y rounded-xl border bg-card">
          <li v-for="member in members" :key="member.id" class="flex h-12 items-center gap-3 px-3 text-sm">
            <span
              class="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold uppercase text-primary"
              aria-hidden="true"
              >{{ (member.name || member.email).slice(0, 1) }}</span
            >
            <span class="min-w-0 flex-1 truncate font-medium"
              >{{ member.name || member.email
              }}<span v-if="member.you" class="font-normal text-muted-foreground"> · You</span></span
            >
            <span class="shrink-0 text-xs capitalize text-muted-foreground">{{ member.role }}</span>
          </li>
        </ul>
      </div>
      <Button v-if="!qr" class="h-11 w-full gap-2 rounded-xl text-base" :disabled="busy" @click="share"
        ><QrCode class="size-4" aria-hidden="true" />Share household</Button
      >
      <div v-else class="space-y-3 rounded-xl border bg-card p-4 text-center">
        <img :src="qr" alt="Scan to join household" class="mx-auto w-60 rounded-lg" />
        <p class="text-xs text-muted-foreground">
          Anyone with this code can join until
          {{ new Date(expires).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) }}.
        </p>
        <div class="flex gap-2">
          <Input aria-label="Share link" :model-value="url" readonly class="h-10 min-w-0 rounded-lg text-base" /><Button
            variant="secondary"
            size="icon"
            class="shrink-0"
            aria-label="Copy link"
            @click="copy"
            ><Copy class="size-4" aria-hidden="true" /></Button
          ><Button v-if="canSend" size="icon" class="shrink-0" aria-label="Send link" @click="send"
            ><Share2 class="size-4" aria-hidden="true"
          /></Button>
        </div>
      </div>
      <Button
        v-if="!leaving"
        variant="ghost"
        class="w-full gap-1.5 text-destructive hover:text-destructive"
        @click="leaving = true"
        ><LogOut class="size-4" aria-hidden="true" />Leave household…</Button
      >
      <div v-else class="space-y-3 rounded-xl border p-4 text-sm">
        <p>Items stay with this household. You will start empty.</p>
        <div class="flex gap-2">
          <Button variant="secondary" class="flex-1" @click="leaving = false">Cancel</Button
          ><Button variant="destructive" class="flex-1" :disabled="busy" @click="leave">Leave household</Button>
        </div>
      </div>
    </section></NuxtLayout
  >
</template>
