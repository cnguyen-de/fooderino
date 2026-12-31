import type { Instant } from '~~/types/pantry';
import type { RecurringRun } from '~~/utils/pantry-ops';
import { localDateOf } from '~~/utils/pantry';

function runText({ listed, binned }: RecurringRun): string | undefined {
  const names = (all: string[]) => (all.length === 1 ? all[0]! : `${all.length} recurring items`);
  if (listed.length) return `${names(listed)} due again, added to your list`;
  if (binned.length) return `Old ${names(binned)} removed`;
  return undefined;
}

/**
 * Handles recurring items whose date has come, in the background while the app is open. It waits for a sync
 * finished today, so what another phone already bought is known. Offline, the items wait under "Probably need".
 */
export function useRecurring() {
  const { view, ops, today, historyComplete } = usePantry();
  const { status, lastSyncedAt } = useSyncEngine();
  const act = usePantryAction();

  const due = computed(
    () =>
      historyComplete.value &&
      status.value === 'idle' &&
      lastSyncedAt.value !== null &&
      localDateOf(lastSyncedAt.value as Instant) === today.value &&
      view.value.due.length > 0
  );
  watch(
    due,
    async (now) => {
      if (!now) return;
      let run: RecurringRun | undefined;
      await act(
        async () => {
          run = await ops.runRecurring();
          return run.undo;
        },
        () => run && runText(run)
      );
    },
    { immediate: true }
  );
}
