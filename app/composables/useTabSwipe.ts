import type { Ref } from 'vue';
import { completesSwipe, directionOf, dragAxis, neighbourTab, startsAtEdge, type SwipeDirection } from '~~/utils/tab-swipe';

/** A sideways drag here already means something else: moving a cursor, or scrolling a row. */
function ownsDrag(target: EventTarget | null, page: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable]')) return true;
  for (let el: Element | null = target; el && el !== page; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/** Swiping `page` sideways follows the finger and switches between Home, Shopping and Cook. */
export function useTabSwipe(page: Ref<HTMLElement | null>) {
  const route = useRoute();
  const nuxtApp = useNuxtApp();
  let start: { x: number; y: number; at: number } | null = null;
  let dragging = false;
  let leaving = false;

  function settle() {
    const el = page.value;
    if (!el?.style.transform) return;
    el.style.transition = 'transform 200ms ease-out';
    el.style.transform = '';
  }

  /** The slide itself is a view transition, styled in tailwind.css by this attribute. */
  async function leave(path: string, direction: SwipeDirection) {
    const root = document.documentElement;
    const clear = () => delete root.dataset.tabSwipe;
    let animated = false;
    root.dataset.tabSwipe = direction;
    const off = nuxtApp.hook('page:view-transition:start', (transition) => {
      animated = true;
      void transition.finished.finally(clear);
    });
    leaving = true;
    try {
      await navigateTo(path);
    } finally {
      leaving = false;
      off();
      if (!animated) clear();
      settle();
    }
  }

  function onStart(e: TouchEvent) {
    // A second finger is a pinch.
    if (e.touches.length !== 1) return onCancel();
    const { clientX: x, clientY: y, target } = e.touches[0]!;
    dragging = false;
    const usable =
      !leaving &&
      (neighbourTab(route.path, 'prev') || neighbourTab(route.path, 'next')) &&
      !startsAtEdge(x, window.innerWidth) &&
      !ownsDrag(target, page.value!);
    start = usable ? { x, y, at: e.timeStamp } : null;
  }

  function onMove(e: TouchEvent) {
    if (!start) return;
    const dx = e.touches[0]!.clientX - start.x;
    if (!dragging) {
      const axis = dragAxis(dx, e.touches[0]!.clientY - start.y);
      if (axis === 'y') start = null;
      if (axis !== 'x') return;
      dragging = true;
    }
    // Keeps the page from scrolling meanwhile, and the lifted finger from counting as a tap.
    if (e.cancelable) e.preventDefault();
    const el = page.value!;
    el.style.transition = 'none';
    // With no tab on that side the page only gives a little.
    el.style.transform = `translateX(${neighbourTab(route.path, directionOf(dx)) ? dx : dx / 5}px)`;
  }

  function onEnd(e: TouchEvent) {
    if (!start || !dragging) return onCancel();
    const dx = e.changedTouches[0]!.clientX - start.x;
    const direction = directionOf(dx);
    const path = neighbourTab(route.path, direction);
    const done = completesSwipe(dx, e.timeStamp - start.at, page.value!.clientWidth);
    start = null;
    dragging = false;
    if (path && done) void leave(path, direction);
    else settle();
  }

  function onCancel() {
    start = null;
    dragging = false;
    settle();
  }

  onMounted(() => {
    const el = page.value;
    if (!el) return;
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onCancel);
  });
}
