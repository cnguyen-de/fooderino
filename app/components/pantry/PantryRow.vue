<script setup lang="ts">
import { Circle, CircleCheck, House, Minus, Plus, Repeat, ShoppingCart, Square } from 'lucide-vue-next';
import type { PantryItem } from '~~/types/pantry';
import { atHomeText, formatAmount, formatRecurrence, oneUse } from '~~/utils/pantry';
const props = defineProps<{
  item: PantryItem;
  /** The alias or tag a search found it by, when that is not its name. */
  matched?: string;
  /** Why the item needs attention, such as its best-before; tints the row. */
  note?: string;
  shop?: boolean;
  adding?: boolean;
  qty?: number;
}>();
const atHome = computed(() => formatAmount(props.item.amount, props.item.unit));
const listed = computed(() => formatAmount(props.item.to_buy, props.item.unit));
const oneTap = computed(() => formatAmount(oneUse(props.item.amount, props.item.unit), props.item.unit));
/** A staple is on the list or not, so listing it again would do nothing. */
const listedStaple = computed(() => props.item.staple && props.item.to_buy > 0);
defineEmits<{ edit: []; action: []; add: []; list: [] }>();
</script>
<template>
  <div
    class="group flex h-9 items-center gap-2 rounded-lg text-sm transition-colors"
    :class="[
      $slots.leading ? 'pl-0' : 'pl-2.5',
      note ? 'bg-orange-500/10' : 'bg-muted/40 focus-within:bg-muted/80 hover:bg-muted/80'
    ]">
    <slot name="leading" />
    <button type="button" class="flex h-9 min-w-0 flex-1 items-center gap-2 text-left" @click="$emit('edit')">
      <span class="min-w-0 flex-1 truncate font-medium" :title="item.name">
        {{ item.name }}<span v-if="matched" class="font-normal text-muted-foreground"> · {{ matched }}</span>
      </span>
      <span
        v-if="item.recurrence"
        class="flex shrink-0 items-center text-muted-foreground"
        :title="`Replaced ${formatRecurrence(item.recurrence)}`"
        ><Repeat class="size-3" aria-hidden="true" /><span class="sr-only"
          >Replaced {{ formatRecurrence(item.recurrence) }}</span
        ></span
      >
      <span v-if="note" class="shrink-0 text-[11px] font-medium text-orange-700 dark:text-orange-300">{{ note }}</span>
      <span
        v-if="adding && item.to_buy > 0"
        class="flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-primary"
        :title="item.staple ? 'On the list' : `${listed} on the list`"
        ><ShoppingCart class="size-3" aria-hidden="true" /><span class="sr-only">On the list</span
        ><template v-if="!item.staple">{{ listed }}</template></span
      >
      <span
        v-if="(shop || adding) && (!item.staple || item.amount > 0)"
        class="flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-muted-foreground"
        :title="atHomeText(item)"
        ><House class="size-3" aria-hidden="true" /><span class="sr-only">At home</span
        ><template v-if="!item.staple">{{ atHome }}</template></span
      >
    </button>
    <template v-if="shop && !adding">
      <span v-if="!item.staple" class="min-w-8 shrink-0 pr-2 text-right text-sm tabular-nums">{{
        formatAmount(qty ?? item.to_buy, item.unit)
      }}</span>
      <button
        type="button"
        class="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
        :aria-label="`Buy ${item.name}`"
        @click="$emit('action')">
        <Square class="size-4" :stroke-width="1.5" aria-hidden="true" />
      </button>
    </template>
    <Button
      v-else-if="adding"
      variant="ghost"
      size="icon"
      class="size-9 shrink-0 text-primary hover:bg-primary/10 hover:text-primary"
      :disabled="listedStaple"
      :aria-label="listedStaple ? `${item.name} is on the list` : `List ${item.name}`"
      @click="$emit('action')"
      ><Plus class="size-4" aria-hidden="true"
    /></Button>
    <template v-else>
      <div v-if="item.staple" class="flex w-24 shrink-0 justify-center">
        <Button
          variant="ghost"
          size="icon"
          class="size-9 hover:bg-primary/10 hover:text-primary"
          :class="item.amount > 0 ? 'text-primary' : 'text-muted-foreground'"
          :aria-label="item.amount > 0 ? `${item.name} is used up` : `${item.name} is at home`"
          :title="item.amount > 0 ? 'At home. Tap when it is used up' : 'Not at home. Tap when you have it'"
          @click="item.amount > 0 ? $emit('action') : $emit('add')"
          ><component :is="item.amount > 0 ? CircleCheck : Circle" class="size-5" aria-hidden="true"
        /></Button>
      </div>
      <div v-else class="flex shrink-0 items-center">
        <Button
          variant="ghost"
          size="icon"
          class="size-9 text-muted-foreground hover:bg-primary/10 hover:text-primary"
          :disabled="item.amount <= 0"
          :aria-label="`Use ${oneTap} ${item.name}`"
          @click="$emit('action')"
          ><Minus class="size-4" aria-hidden="true"
        /></Button>
        <span
          class="min-w-6 text-center text-sm font-semibold tabular-nums"
          :class="item.amount > 0 ? 'text-foreground' : 'text-muted-foreground'"
          >{{ atHome }}</span
        >
        <Button
          variant="ghost"
          size="icon"
          class="size-9 text-muted-foreground hover:bg-primary/10 hover:text-primary"
          :aria-label="`Add one ${item.name}`"
          @click="$emit('add')"
          ><Plus class="size-4" aria-hidden="true"
        /></Button>
      </div>
      <Button
        variant="ghost"
        size="icon"
        class="relative size-9 shrink-0 hover:bg-primary/10 hover:text-primary disabled:opacity-100"
        :class="item.amount <= 0 || item.to_buy > 0 ? 'text-primary' : 'text-muted-foreground'"
        :disabled="listedStaple"
        :aria-label="
          listedStaple
            ? `${item.name} is on the shopping list`
            : `Add ${item.name} to the shopping list${item.to_buy > 0 ? `, ${listed} listed` : ''}`
        "
        @click="$emit('list')"
        ><ShoppingCart class="size-4" aria-hidden="true" /><span
          v-if="item.to_buy > 0"
          class="absolute right-1.5 top-1.5 size-2 ring-2 ring-background rounded-full bg-primary"
          aria-hidden="true"
      /></Button>
    </template>
  </div>
</template>
