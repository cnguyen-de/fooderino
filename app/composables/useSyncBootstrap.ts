import { resolveAccountChange } from '~~/utils/account';
import { getSyncState } from '~~/utils/sync-state';
import { db } from '~~/utils/db';

/**
 * Called once by app.vue. Page layouts only read sync-hydrated: mounting a
 * new page must not restart the engine or recreate its Realtime subscription.
 */
export function useSyncBootstrap() {
  const user = useSupabaseUser();
  const { start, stop } = useSyncEngine();
  const hydrated = useState<boolean>('sync-hydrated', () => false);

  let boots = 0;
  let accounts: Promise<unknown> = Promise.resolve();

  async function boot(userId: string | null): Promise<void> {
    const mine = ++boots;
    const isCurrent = () => mine === boots;
    // First, so the last account's running work cannot write into the next one's data.
    stop();
    hydrated.value = false;
    if (!userId) return;

    // One at a time: two switches at once could leave the data marked as the wrong account's.
    accounts = accounts.catch(() => {}).then(() => (isCurrent() ? resolveAccountChange(userId) : null));
    await accounts;
    const { hydrated_at } = await getSyncState(db);
    if (!isCurrent()) return;
    // A device that has pulled before opens at once; a first launch waits for one attempt.
    hydrated.value = hydrated_at !== null;
    await start();
    if (isCurrent()) hydrated.value = true;
  }

  onMounted(() => {
    void boot(user.value?.id ?? null);
  });

  watch(
    () => user.value?.id ?? null,
    (userId) => {
      void boot(userId);
    }
  );

  return { hydrated };
}
