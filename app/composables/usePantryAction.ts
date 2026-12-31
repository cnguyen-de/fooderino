import { toast } from 'vue-sonner';
import type { UndoHandle } from './usePantry';

export function usePantryAction() {
  const { ops } = usePantry();
  return async (work: () => Promise<UndoHandle | null>, message?: string | (() => string | undefined)) => {
    try {
      const handle = await work();
      const text = typeof message === 'function' ? message() : message;
      if (handle && text)
        toast(text, {
          action: {
            label: 'Undo',
            onClick: () => {
              void ops.undo(handle).catch((e) => toast.error(e.message));
            }
          }
        });
      return handle;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save that change.');
      return null;
    }
  };
}
