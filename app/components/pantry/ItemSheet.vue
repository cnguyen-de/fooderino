<script setup lang="ts">
import type { Instant, ItemId, ItemMetadata, TagKind } from '~~/types/pantry';
import type { Month } from '~~/types/season';
import AmountStepper from '~/components/pantry/AmountStepper.vue';
import BestBeforePicker from '~/components/pantry/BestBeforePicker.vue';
import DetailRow from '~/components/pantry/DetailRow.vue';
import RecurrencePicker from '~/components/pantry/RecurrencePicker.vue';
import TagPicker from '~/components/pantry/TagPicker.vue';
import { bestBeforeText, isUseSoon, recurrenceText } from '~/utils/best-before';
import { amountField, daysBetween, localDate, localDateOf, normName, parseAmount } from '~~/utils/pantry';
import { formatSeason, importsOf, matchCalendar, monthName } from '~~/utils/seasons';
import { SEASON_CALENDAR } from '~~/utils/seasons/calendar';
import { toast } from 'vue-sonner';
import {
  CalendarClock,
  ChevronRight,
  CircleCheck,
  History,
  MapPin,
  Merge,
  Plus,
  Repeat,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  Trash2,
  X
} from 'lucide-vue-next';
import {
  AlertDialogRoot,
  AlertDialogPortal,
  AlertDialogOverlay,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel
} from 'radix-vue';
const props = defineProps<{ id: ItemId | null; creating?: boolean; initialName?: string }>();
const emit = defineEmits<{ close: []; changed: [] }>();
const { view, search, ops, tagOptions, today } = usePantry();
const act = usePantryAction();
const newItem = (name = ''): ItemMetadata => ({
  name,
  aliases: [],
  tags: [],
  unit: 'count',
  default_amount: 1,
  shelf_life_days: null,
  season: null,
  recurrence: null,
  staple: false
});
const draft = ref(newItem());
const amount = ref('');
const toBuy = ref('');
const defaultAmount = ref('');
const best = ref('');
const shelf = ref('');
const alias = ref('');
const typedTags = reactive<Record<TagKind, string>>({ place: '', store: '', other: '' });
/** What each field was filled with, so a field left alone keeps the stored value, not its rounded text. */
const loaded = shallowRef({
  amount: 0,
  to_buy: 0,
  default_amount: 0,
  text: { amount: '', to_buy: '', default_amount: '' },
  best: '',
  meta: ''
});
type AmountField = keyof typeof loaded.value.text;
const read = (field: AmountField, text: string) =>
  text.trim() === loaded.value.text[field] ? loaded.value[field] : parseAmount(text);
const unreadable = computed(() =>
  [read('amount', amount.value), read('to_buy', toBuy.value), read('default_amount', defaultAmount.value)].some(
    (n) => n === null
  )
);
const badShelf = computed(() => !/^\d*$/.test(String(shelf.value).trim()));
const savable = computed(() => draft.value.name.trim() !== '' && !unreadable.value && !badShelf.value);
const metaText = () => JSON.stringify([draft.value, shelf.value, defaultAmount.value]);
const dirty = computed(
  () =>
    metaText() !== loaded.value.meta ||
    amount.value.trim() !== loaded.value.text.amount ||
    toBuy.value.trim() !== loaded.value.text.to_buy ||
    best.value !== loaded.value.best ||
    [alias.value, ...Object.values(typedTags)].some((text) => text.trim() !== '')
);
/** One tap of a stepper. Nobody counts single grams. */
const step = computed(() =>
  draft.value.unit === 'gram' ? (draft.value.default_amount > 1 ? draft.value.default_amount : 100) : 1
);
const has = (field: 'amount' | 'to_buy', text: string) => (read(field, text) ?? 0) > 0;
/** Its amounts are hidden from then on, so text that cannot be read goes back to what it was. */
function setStaple(on: boolean) {
  draft.value.staple = on;
  if (!on) return;
  const { text } = loaded.value;
  if (read('amount', amount.value) === null) amount.value = text.amount;
  if (read('to_buy', toBuy.value) === null) toBuy.value = text.to_buy;
  if (read('default_amount', defaultAmount.value) === null) defaultAmount.value = text.default_amount;
}
/** A staple that is gone goes on the list, and one that is back comes off it. Both can still be changed. */
function setAtHome(on: boolean) {
  amount.value = !on ? '0' : loaded.value.amount > 0 ? loaded.value.text.amount : '1';
  if (on === has('to_buy', toBuy.value)) toBuy.value = on ? '0' : '1';
}
const tagNames = (kind: TagKind) => tagOptions.value.filter((t) => t.kind === kind).map((t) => t.name);
const chosen = (kind: TagKind) =>
  draft.value.tags
    .filter((t) => t.kind === kind)
    .map((t) => t.name)
    .join(', ');

type Section = 'best' | 'recurring' | 'place' | 'store' | 'more';
/** The one section showing its fields; the others show only their value. */
const section = ref<Section | null>(null);
const sectionOpen = (name: Section) => section.value === name;
const showSection = (name: Section, open: boolean) => {
  if (open) section.value = name;
  else if (section.value === name) section.value = null;
};

const mergeQuery = ref('');
const merging = ref(false);
const mergePane = ref<HTMLElement | null>(null);
const deleting = ref(false);
const removing = ref(false);
const busy = ref(false);
const MONTHS = Array.from({ length: 12 }, (_, i) => (i + 1) as Month);
/** A calendar season follows the name as it is typed; one the user picked or cleared stays. */
const seasonOrigin = ref<'calendar' | 'user' | null>(null);
const calendarSeason = computed(() =>
  props.creating ? (matchCalendar(SEASON_CALENDAR, [draft.value.name, ...draft.value.aliases])?.season ?? null) : null
);
/** Outside its season it can still be good; these months are the calendar's, not the user's to edit. */
const alsoGood = computed(() =>
  draft.value.season
    ? importsOf(SEASON_CALENDAR, draft.value)
        .map((window) => `${formatSeason(window)} (${window.origin ? `from ${window.origin}` : 'imported'})`)
        .join(', ')
    : ''
);
function prefillSeason() {
  if (!props.creating || seasonOrigin.value === 'user') return;
  draft.value.season = calendarSeason.value && { ...calendarSeason.value };
  seasonOrigin.value = calendarSeason.value ? 'calendar' : null;
}
watch(calendarSeason, prefillSeason);
function pickMonth(end: 'from' | 'to', value: string) {
  seasonOrigin.value = 'user';
  if (value === '') {
    draft.value.season = null;
    return;
  }
  const month = Number(value) as Month;
  draft.value.season = { ...(draft.value.season ?? { from: month, to: month }), [end]: month };
}
function clearSeason() {
  draft.value.season = null;
  seasonOrigin.value = 'user';
}

const moreText = computed(() => {
  const { season, aliases } = draft.value;
  return [
    season && formatSeason(season),
    aliases.length && `${aliases.length} other ${aliases.length === 1 ? 'name' : 'names'}`,
    chosen('other')
  ]
    .filter(Boolean)
    .join(' · ');
});
function agoText(at: Instant) {
  const days = daysBetween(localDateOf(at), today.value);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}
const historyText = computed(() => {
  if (!props.id) return '';
  const events = view.value.history(props.id);
  const undone = new Set(events.flatMap((e) => (e.kind === 'correction' && e.reverses ? [e.reverses] : [])));
  const last = (kind: 'purchase' | 'consume') => events.find((e) => e.kind === kind && !undone.has(e.id))?.occurred_at;
  const bought = last('purchase');
  if (bought) return `Bought ${agoText(bought)}`;
  const used = last('consume');
  return used ? `Used ${agoText(used)}` : '';
});

watch([() => props.id, () => props.creating], ([id, creating]) => {
  const item = id ? view.value.byId(id) : null;
  if (!item && !creating) return;
  draft.value = item
    ? {
        name: item.name,
        aliases: [...item.aliases],
        tags: item.tags.map((t) => ({ ...t })),
        unit: item.unit,
        default_amount: item.default_amount,
        shelf_life_days: item.shelf_life_days,
        season: item.season,
        recurrence: item.recurrence,
        staple: item.staple
      }
    : newItem(props.initialName?.trim());
  const unit = draft.value.unit;
  const start = { amount: item?.amount ?? 1, to_buy: item?.to_buy ?? 0, default_amount: draft.value.default_amount };
  const text = {
    amount: amountField(start.amount, unit),
    to_buy: amountField(start.to_buy, unit),
    default_amount: amountField(start.default_amount, unit)
  };
  amount.value = text.amount;
  toBuy.value = text.to_buy;
  defaultAmount.value = text.default_amount;
  best.value = item?.best_before ?? '';
  shelf.value = item?.shelf_life_days?.toString() ?? '';
  alias.value = '';
  Object.assign(typedTags, { place: '', store: '', other: '' });
  // Where a new item goes is the one thing worth asking; everything else has a default.
  section.value = creating ? 'place' : null;
  seasonOrigin.value = null;
  prefillSeason();
  merging.value = false;
  deleting.value = false;
  mergeQuery.value = '';
  loaded.value = { ...start, text, best: best.value, meta: metaText() };
});
// Follow the live stock (a member used one, or "Add to list" was tapped) in every field not edited here,
// so saving never writes back a stale amount.
watch(
  () => (props.id ? view.value.byId(props.id) : undefined),
  (live) => {
    if (!live) return;
    const before = loaded.value;
    const unit = draft.value.unit;
    const next = { ...before, text: { ...before.text } };
    if (amount.value.trim() === before.text.amount) {
      next.amount = live.amount;
      amount.value = next.text.amount = amountField(live.amount, unit);
    }
    if (toBuy.value.trim() === before.text.to_buy) {
      next.to_buy = live.to_buy;
      toBuy.value = next.text.to_buy = amountField(live.to_buy, unit);
    }
    if (best.value === before.best) best.value = next.best = live.best_before ?? '';
    loaded.value = next;
  }
);
// Amounts merge only between items counted the same way; the server refuses the rest.
const matches = computed(() =>
  search(mergeQuery.value).filter((h) => h.item.id !== props.id && h.item.unit === draft.value.unit)
);
/** It opens at the end of the sheet, below what is on screen. */
function focusMerge(vnode: { el: unknown }) {
  (vnode.el as HTMLElement).focus({ preventScroll: true });
}
watch([merging, matches], () => mergePane.value?.scrollIntoView({ block: 'nearest' }), { flush: 'post' });
function focusName(vnode: { el: unknown }) {
  const input = vnode.el as HTMLElement | null;
  if (!props.creating || draft.value.name || !input?.focus) return;
  input.focus({ preventScroll: true });
  // The sheet's focus trap starts after this and, having missed it, moves focus to the sheet itself. Take it
  // back once; later, a tap on empty space may still put the keyboard away.
  const sheet = input.closest('[role="dialog"]');
  sheet?.addEventListener('focusin', (e) => e.target === sheet && input.focus({ preventScroll: true }), { once: true });
}
function addAlias() {
  const value = alias.value.trim();
  if (value && !draft.value.aliases.includes(value)) draft.value.aliases.push(value);
  alias.value = '';
}
function addTypedTags() {
  for (const kind of ['place', 'store', 'other'] as const) {
    const name = typedTags[kind].trim();
    if (name && !draft.value.tags.some((t) => t.kind === kind && normName(t.name) === normName(name)))
      draft.value.tags.push({ kind, name });
    typedTags[kind] = '';
  }
}
async function save() {
  if (busy.value || !savable.value) return;
  busy.value = true;
  try {
    addAlias();
    addTypedTags();
    const edited = (field: 'amount' | 'to_buy', text: string) =>
      props.creating || text.trim() !== loaded.value.text[field];
    const fields = {
      ...draft.value,
      default_amount: read('default_amount', defaultAmount.value)!,
      shelf_life_days: String(shelf.value).trim() === '' ? null : Number(shelf.value),
      ...(edited('amount', amount.value) && { amount: read('amount', amount.value)! }),
      ...(edited('to_buy', toBuy.value) && { to_buy: read('to_buy', toBuy.value)! }),
      ...((props.creating || best.value !== loaded.value.best) && {
        best_before: best.value ? localDate(best.value) : null
      })
    };
    if (props.creating) {
      if (!(await ops.createItem(fields))) return;
      toast(`Added ${draft.value.name.trim()}`);
    } else if (props.id) {
      if (await ops.editItem(props.id, fields)) toast('Item saved');
    }
    emit('changed');
    emit('close');
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Could not save item.');
  } finally {
    busy.value = false;
  }
}
async function list() {
  if (props.id && (await act(() => ops.addToShopping(props.id!), `Listed ${draft.value.name}`))) emit('changed');
}
/** A merge cannot be undone, so it returns no handle. The sheet closes either way: its draft describes an item that is gone. */
async function merge(into: ItemId, name: string) {
  if (!props.id || busy.value) return;
  busy.value = true;
  try {
    await ops.merge(props.id, into);
    toast(`Merged into ${name}`);
    emit('changed');
    emit('close');
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Could not merge the items.');
  } finally {
    busy.value = false;
  }
}
async function remove() {
  if (!props.id || removing.value) return;
  removing.value = true;
  const handle = await act(() => ops.deleteItem(props.id!), 'Item deleted');
  removing.value = false;
  if (handle) {
    deleting.value = false;
    emit('changed');
    emit('close');
  }
}
</script>
<template>
  <Drawer :open="!!id || !!creating" @update:open="!$event && emit('close')">
    <DrawerContent class="mx-auto max-h-[90dvh] max-w-xl rounded-t-2xl">
      <form class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="save">
        <DrawerHeader class="flex items-center gap-2 px-4 pb-3 pt-3 text-left">
          <DrawerTitle class="sr-only">{{ creating ? 'Add item at home' : `${draft.name} details` }}</DrawerTitle>
          <DrawerDescription class="sr-only">Name, quantity and storage for this item.</DrawerDescription>
          <Input
            v-model="draft.name"
            aria-label="Name"
            :placeholder="creating ? 'What did you get?' : 'Name'"
            autocomplete="off"
            class="h-11 min-w-0 flex-1 rounded-xl border-0 bg-muted/50 text-lg font-semibold shadow-none focus-visible:ring-offset-0"
            @vue:mounted="focusName" />
          <button
            v-if="id"
            type="button"
            :aria-label="`Add ${draft.name} to the shopping list`"
            title="Add to list"
            :disabled="draft.staple && has('to_buy', toBuy)"
            class="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary active:bg-primary/20 disabled:opacity-40"
            @click="list">
            <ShoppingCart class="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Close item"
            class="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground hover:text-foreground"
            @click="emit('close')">
            <X class="size-4" aria-hidden="true" />
          </button>
        </DrawerHeader>
        <div
          class="min-h-0 space-y-3 overflow-y-auto px-4"
          :class="creating || dirty ? 'pb-4' : 'pb-[max(1.25rem,env(safe-area-inset-bottom))]'">
          <div v-if="draft.staple" class="grid grid-cols-2 gap-2">
            <label class="flex h-14 min-w-0 items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 text-sm font-medium"
              >At home<Switch
                aria-label="At home"
                :checked="has('amount', amount)"
                @update:checked="setAtHome($event)" /></label
            ><label
              class="flex h-14 min-w-0 items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 text-sm font-medium"
              >To buy<Switch
                aria-label="To buy"
                :checked="has('to_buy', toBuy)"
                @update:checked="toBuy = $event ? '1' : '0'"
            /></label>
          </div>
          <div v-else class="grid grid-cols-2 gap-2">
            <AmountStepper
              v-model="amount"
              label="At home"
              input-label="Amount at home"
              :unit="draft.unit"
              :step="step"
              :invalid="read('amount', amount) === null" />
            <AmountStepper
              v-model="toBuy"
              label="To buy"
              input-label="Amount to buy"
              :unit="draft.unit"
              :step="step"
              :invalid="read('to_buy', toBuy) === null" />
          </div>
          <p v-if="unreadable" role="alert" class="text-xs text-destructive">Enter amounts like 2, 0.5 or 1/3.</p>
          <div class="divide-y rounded-xl border">
            <label class="flex h-11 items-center gap-2.5 px-3 text-sm">
              <CircleCheck class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span class="shrink-0 font-medium">Staple</span>
              <span class="min-w-0 flex-1 truncate text-right text-muted-foreground">Without an amount</span>
              <Switch aria-label="Staple" :checked="draft.staple" @update:checked="setStaple($event)" />
            </label>
            <DetailRow
              :icon="CalendarClock"
              label="Best before"
              :value="bestBeforeText(best, today)"
              empty="Not set"
              :alert="isUseSoon(best, today)"
              :open="sectionOpen('best')"
              @update:open="showSection('best', $event)">
              <BestBeforePicker v-model="best" :today="today" label="Best before" />
            </DetailRow>
            <DetailRow
              :icon="Repeat"
              label="Recurring"
              :value="recurrenceText(draft.recurrence, today)"
              empty="Off"
              :open="sectionOpen('recurring')"
              @update:open="showSection('recurring', $event)">
              <RecurrencePicker v-model="draft.recurrence" :today="today" />
            </DetailRow>
            <DetailRow
              :icon="MapPin"
              label="Place"
              :value="chosen('place')"
              empty="Not set"
              :open="sectionOpen('place')"
              @update:open="showSection('place', $event)">
              <TagPicker
                v-model="draft.tags"
                v-model:typed="typedTags.place"
                kind="place"
                :options="tagNames('place')"
                placeholder="Another place…" />
            </DetailRow>
            <DetailRow
              :icon="Store"
              label="Store"
              :value="chosen('store')"
              empty="Anywhere"
              :open="sectionOpen('store')"
              @update:open="showSection('store', $event)">
              <TagPicker
                v-model="draft.tags"
                v-model:typed="typedTags.store"
                kind="store"
                :options="tagNames('store')"
                placeholder="Another store…" />
            </DetailRow>
            <NuxtLink
              v-if="id"
              :to="{ path: '/logs', query: { item: id } }"
              class="flex h-11 items-center gap-2.5 px-3 text-sm"
              @click="emit('close')">
              <History class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span class="shrink-0 font-medium">History</span>
              <span class="min-w-0 flex-1 truncate text-right text-muted-foreground">{{ historyText }}</span>
              <ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </NuxtLink>
            <DetailRow
              :icon="SlidersHorizontal"
              label="More"
              :value="moreText"
              :open="sectionOpen('more')"
              @update:open="showSection('more', $event)">
              <div class="space-y-4">
                <div class="grid grid-cols-2 gap-3">
                  <label v-if="!draft.staple" class="min-w-0 space-y-1 text-xs font-medium"
                    >Usual amount to buy<Input
                      v-model="defaultAmount"
                      aria-label="Default amount"
                      type="text"
                      inputmode="decimal"
                      autocomplete="off"
                      :aria-invalid="read('default_amount', defaultAmount) === null"
                      class="h-10 rounded-lg bg-background text-base font-normal aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-destructive"
                  /></label>
                  <label class="min-w-0 space-y-1 text-xs font-medium"
                    >Keeps for · days<Input
                      v-model="shelf"
                      aria-label="Shelf life in days"
                      type="text"
                      inputmode="numeric"
                      autocomplete="off"
                      placeholder="Not set"
                      :aria-invalid="badShelf"
                      class="h-10 rounded-lg bg-background text-base font-normal aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-destructive"
                  /></label>
                </div>
                <p v-if="badShelf" role="alert" class="text-xs text-destructive">Enter whole days, such as 7.</p>
                <fieldset class="space-y-2">
                  <div class="flex items-baseline justify-between gap-2">
                    <legend class="text-xs font-medium">Season</legend>
                    <span v-if="seasonOrigin === 'calendar' && draft.season" class="text-[11px] text-muted-foreground"
                      >Filled from the season calendar</span
                    >
                  </div>
                  <div class="flex items-end gap-2">
                    <label class="min-w-0 flex-1 space-y-1 text-xs"
                      ><span class="text-muted-foreground">Begin</span
                      ><select
                        aria-label="Season begins"
                        class="h-10 w-full rounded-lg border bg-background px-2 text-base"
                        :value="draft.season?.from ?? ''"
                        @change="pickMonth('from', ($event.target as HTMLSelectElement).value)">
                        <option value="">No season</option>
                        <option v-for="m in MONTHS" :key="m" :value="m">{{ monthName(m, 'long') }}</option>
                      </select></label
                    ><label class="min-w-0 flex-1 space-y-1 text-xs"
                      ><span class="text-muted-foreground">End</span
                      ><select
                        aria-label="Season ends"
                        class="h-10 w-full rounded-lg border bg-background px-2 text-base"
                        :value="draft.season?.to ?? ''"
                        @change="pickMonth('to', ($event.target as HTMLSelectElement).value)">
                        <option value="">No season</option>
                        <option v-for="m in MONTHS" :key="m" :value="m">{{ monthName(m, 'long') }}</option>
                      </select></label
                    ><Button
                      v-if="draft.season"
                      type="button"
                      variant="ghost"
                      size="xs"
                      class="h-10 shrink-0 text-xs text-muted-foreground"
                      @click="clearSeason"
                      >No season</Button
                    >
                  </div>
                  <p v-if="alsoGood" class="text-xs text-muted-foreground">Also good {{ alsoGood }}</p>
                </fieldset>
                <div class="space-y-2">
                  <label for="item-alias" class="text-xs font-medium">Other names</label>
                  <div v-if="draft.aliases.length" class="flex flex-wrap gap-1.5">
                    <button
                      v-for="(value, i) in draft.aliases"
                      :key="value"
                      type="button"
                      class="inline-flex h-8 items-center gap-1 rounded-full bg-muted px-3 text-sm"
                      :aria-label="`Remove alias ${value}`"
                      @click="draft.aliases.splice(i, 1)">
                      {{ value }}<X class="size-3.5 text-muted-foreground" aria-hidden="true" />
                    </button>
                  </div>
                  <div class="flex gap-2">
                    <Input
                      id="item-alias"
                      v-model="alias"
                      aria-label="New alias"
                      placeholder="Another name to search by"
                      class="h-10 min-w-0 rounded-lg text-base"
                      @keydown.enter.prevent="addAlias" /><Button
                      v-if="alias.trim()"
                      type="button"
                      variant="secondary"
                      aria-label="Add alias"
                      class="size-10 shrink-0 p-0"
                      @click="addAlias"
                      ><Plus class="size-4"
                    /></Button>
                  </div>
                </div>
                <div class="space-y-2">
                  <span class="block text-xs font-medium">Tags</span>
                  <TagPicker
                    v-model="draft.tags"
                    v-model:typed="typedTags.other"
                    kind="other"
                    :options="tagNames('other')"
                    placeholder="Add a tag…" />
                </div>
                <div v-if="id" class="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    class="gap-1.5"
                    :aria-expanded="merging"
                    @click="merging = !merging"
                    ><Merge class="size-4" aria-hidden="true" />Merge into…</Button
                  ><Button
                    type="button"
                    variant="secondary"
                    class="gap-1.5 text-destructive hover:text-destructive"
                    @click="deleting = !deleting"
                    ><Trash2 class="size-4" aria-hidden="true" />Delete</Button
                  >
                </div>
                <div v-if="merging" ref="mergePane" class="scroll-mb-3 space-y-2 rounded-lg bg-muted/40 p-3">
                  <p class="text-xs text-muted-foreground">Combines stock, names and tags. This cannot be undone.</p>
                  <Input
                    v-model="mergeQuery"
                    aria-label="Find merge target"
                    @vue:mounted="focusMerge"
                    placeholder="Find another item"
                    class="h-10 text-base" /><Button
                    v-for="hit in matches"
                    :key="hit.item.id"
                    type="button"
                    variant="outline"
                    size="sm"
                    class="w-full"
                    :disabled="busy"
                    @click="merge(hit.item.id, hit.item.name)"
                    >Merge into {{ hit.item.name }}</Button
                  >
                </div>
              </div>
            </DetailRow>
          </div>
        </div>
        <footer
          v-if="creating || dirty"
          class="shrink-0 border-t bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button type="submit" :disabled="busy || !savable" class="h-11 w-full rounded-xl text-base">{{
            busy ? 'Saving…' : creating ? 'Add item' : 'Save changes'
          }}</Button>
        </footer>
      </form>
    </DrawerContent>
  </Drawer>
  <AlertDialogRoot v-model:open="deleting">
    <AlertDialogPortal>
      <AlertDialogOverlay class="fixed inset-0 z-[60] bg-black/60" />
      <AlertDialogContent
        class="fixed left-1/2 top-1/2 z-[70] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border bg-background p-5 shadow-xl">
        <AlertDialogTitle class="text-base font-semibold">Delete “{{ draft.name }}”?</AlertDialogTitle>
        <AlertDialogDescription class="mt-2 text-sm text-muted-foreground"
          >It will disappear from your home and shopping list.</AlertDialogDescription
        >
        <div class="mt-5 flex justify-end gap-2">
          <AlertDialogCancel as-child
            ><Button type="button" variant="secondary" :disabled="removing">Cancel</Button></AlertDialogCancel
          >
          <Button type="button" variant="destructive" :disabled="removing" @click="remove">{{
            removing ? 'Deleting…' : 'Delete item'
          }}</Button>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>
