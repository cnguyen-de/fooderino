import type { Ref } from 'vue';
import { completesSwipe, dragAxis, startsAtEdge, TAB_PATHS } from '~~/utils/tab-swipe';

export interface TabSlideOptions {
  /** The tab on screen. */
  shown: Readonly<Ref<number>>;
  /** The tab the route is on, which a swipe that is let go too early returns to. */
  active: Readonly<Ref<number | null>>;
  /** Puts a tab on screen and resolves once the DOM shows it. */
  show: (tab: number) => Promise<void>;
  /** Makes it the current page. */
  open: (tab: number) => unknown;
}

/** One slide under a finger. */
interface Held {
  from: number;
  to: number;
  /** Null where the browser has no view transitions or the user asked for less motion: the tab then just changes. */
  transition: ViewTransition | null;
  /** 0 is where the slide began, 1 is the new tab in place. */
  progress: number;
}

const PAGER = '(tab-pager)';
const LONGEST_FINISH = 280;
const SHORTEST_FINISH = 120;

/** A sideways drag here already means something else: moving a cursor, or scrolling a row. */
function ownsDrag(target: EventTarget | null, pager: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable]')) return true;
  for (let el: Element | null = target; el && el !== pager; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/** Slides between the tabs inside `pager` with a view transition, played on a tap and led by the finger on a swipe. */
export function useTabSlide(pager: Ref<HTMLElement | null>, { shown, active, show, open }: TabSlideOptions) {
  const root = document.documentElement;
  let current: ViewTransition | null = null;

  function transitionTo(tab: number, held: boolean): ViewTransition | null {
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    root.dataset.tabSlide = tab > shown.value ? 'next' : 'prev';
    if (held) root.dataset.tabHeld = '';
    else delete root.dataset.tabHeld;
    const transition = document.startViewTransition(() => show(tab));
    current = transition;
    const clear = () => {
      if (current !== transition) return;
      current = null;
      delete root.dataset.tabSlide;
      delete root.dataset.tabHeld;
    };
    transition.finished.then(clear, clear);
    // Another transition may skip this one before it is ready. The tab has changed all the same.
    transition.ready.catch(() => {});
    return transition;
  }

  async function slideTo(tab: number): Promise<void> {
    if (!transitionTo(tab, false)) await show(tab);
  }

  /** Moves the paused slide to where the finger is. Until its snapshots are taken there is nothing to move. */
  function follow({ progress }: Held) {
    for (const animation of document.getAnimations()) {
      const effect = animation.effect;
      if (!(effect instanceof KeyframeEffect) || !effect.pseudoElement?.endsWith(PAGER)) continue;
      animation.currentTime = progress * Number(effect.getComputedTiming().duration);
    }
  }

  /** From where the finger let go to either end, slower the longer the way. */
  async function finish(held: Held, commit: boolean): Promise<void> {
    const { from, to, transition, progress } = held;
    // At once, so the tab bar answers the finger and not the end of the slide.
    if (commit) void open(to);
    if (!transition) {
      if (commit) await show(to);
      return;
    }
    const ready = await transition.ready.then(
      () => true,
      () => false
    );
    if (ready) {
      const step = to > from ? 1 : -1;
      const end = commit ? 1 : 0;
      const timing = {
        duration: Math.max(SHORTEST_FINISH, LONGEST_FINISH * Math.abs(end - progress)),
        easing: 'cubic-bezier(0.2, 0, 0, 1)',
        fill: 'forwards' as const
      };
      const move = (part: 'old' | 'new', offset: (at: number) => number) =>
        root.animate(
          [progress, end].map((at) => ({ transform: `translateX(${offset(at) * step * 100}%)` })),
          { ...timing, pseudoElement: `::view-transition-${part}${PAGER}` }
        );
      const moves = [move('old', (at) => -at), move('new', (at) => 1 - at)];
      // They hold the last frame until the transition is gone. Left in place, they would also hold the next one.
      const drop = () => moves.forEach((animation) => animation.cancel());
      transition.finished.then(drop, drop);
      await Promise.all(moves.map((animation) => animation.finished)).catch(() => {});
    }
    if (!commit) await show(active.value ?? from);
    transition.skipTransition();
  }

  let start: { x: number; y: number; at: number } | null = null;
  let held: Held | null = null;

  function release(commit: boolean) {
    start = null;
    const slide = held;
    held = null;
    if (slide) void finish(slide, commit);
  }

  function onStart(e: TouchEvent) {
    // A second finger is a pinch.
    if (e.touches.length !== 1) return release(false);
    const { clientX: x, clientY: y, target } = e.touches[0]!;
    const usable = !current && !startsAtEdge(x, window.innerWidth) && !ownsDrag(target, pager.value!);
    start = usable ? { x, y, at: e.timeStamp } : null;
  }

  function onMove(e: TouchEvent) {
    if (!start) return;
    const dx = e.touches[0]!.clientX - start.x;
    if (!held) {
      const axis = dragAxis(dx, e.touches[0]!.clientY - start.y);
      if (!axis) return;
      const from = shown.value;
      const to = from + (dx < 0 ? 1 : -1);
      if (axis === 'y' || !(to in TAB_PATHS)) {
        start = null;
        return;
      }
      const slide: Held = { from, to, transition: transitionTo(to, true), progress: 0 };
      held = slide;
      void slide.transition?.ready.then(() => follow(slide)).catch(() => {});
    }
    // Keeps the page from scrolling meanwhile, and the lifted finger from counting as a tap.
    if (e.cancelable) e.preventDefault();
    const towards = held.to > held.from ? -dx : dx;
    held.progress = Math.min(1, Math.max(0, towards / pager.value!.clientWidth));
    if (held.transition) follow(held);
  }

  function onEnd(e: TouchEvent) {
    if (!start || !held) return release(false);
    const dx = e.changedTouches[0]!.clientX - start.x;
    const towards = held.to > held.from ? -dx : dx;
    release(completesSwipe(towards, e.timeStamp - start.at, pager.value!.clientWidth));
  }

  // The pager appears only once the household is loaded.
  watch(pager, (el) => {
    if (!el) return;
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', () => release(false));
  });

  return { slideTo };
}
