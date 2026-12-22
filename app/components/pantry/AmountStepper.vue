<script setup lang="ts">
import { Minus, Plus } from 'lucide-vue-next';
import type { Unit } from '~~/types/pantry';
import { amountField, parseAmount, roundAmount } from '~~/utils/pantry';
const props = defineProps<{ label: string; inputLabel: string; unit: Unit; step: number; invalid?: boolean }>();
/** The field's text, so "1/3" or "0,5" can be typed between taps. */
const text = defineModel<string>({ required: true });
const amount = computed(() => parseAmount(text.value));
function bump(by: number) {
  text.value = amountField(roundAmount(Math.max(0, (amount.value ?? 0) + by)), props.unit);
}
</script>
<template>
  <div class="min-w-0 rounded-xl bg-muted/50 p-1.5">
    <span class="block pt-1 text-center text-xs font-medium text-muted-foreground"
      >{{ label }}<template v-if="unit === 'gram'"> · g</template></span
    >
    <div class="flex items-center">
      <button
        type="button"
        class="flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary active:bg-primary/10 disabled:opacity-40"
        :aria-label="`Less: ${inputLabel}`"
        :disabled="amount === 0"
        @click="bump(-step)">
        <Minus class="size-4" aria-hidden="true" />
      </button>
      <Input
        v-model="text"
        :aria-label="inputLabel"
        type="text"
        inputmode="decimal"
        autocomplete="off"
        :aria-invalid="invalid"
        class="h-10 min-w-0 rounded-lg border-0 bg-transparent px-1 text-center text-xl font-semibold tabular-nums shadow-none focus-visible:ring-offset-0 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-destructive"
        @focus="($event.target as HTMLInputElement).select()" />
      <button
        type="button"
        class="flex size-10 shrink-0 items-center justify-center rounded-lg text-primary transition-colors hover:bg-primary/10 active:bg-primary/10"
        :aria-label="`More: ${inputLabel}`"
        @click="bump(step)">
        <Plus class="size-4" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
