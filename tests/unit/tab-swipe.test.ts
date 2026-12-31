import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, ref, watch } from 'vue';
import { useTabSlide } from '../../app/composables/useTabSlide';
import { completesSwipe, dragAxis, TAB_PATHS, tabOf } from '~~/utils/tab-swipe';

describe('swipe rules', () => {
  it('knows the tab each page is shown in, and that recipes and editors are pages of their own', () => {
    expect(TAB_PATHS.map(tabOf)).toEqual([0, 1, 2]);
    expect(['/shop/', '/cook/recipes', '/cook/history'].map(tabOf)).toEqual([1, 2, 2]);
    expect(['/cook/recipes/new', '/cook/recipes/1/edit', '/settings', '/'].map(tabOf)).toEqual([
      null,
      null,
      null,
      null
    ]);
  });

  it('takes a drag as sideways only when it clearly is', () => {
    expect(dragAxis(5, 5)).toBeNull();
    expect(dragAxis(20, 5)).toBe('x');
    expect(dragAxis(20, 18)).toBe('y');
  });

  it('switches after a third of the width, or on a quick flick', () => {
    expect(completesSwipe(150, 900, 400)).toBe(true);
    expect(completesSwipe(60, 100, 400)).toBe(true);
    expect(completesSwipe(60, 900, 400)).toBe(false);
    expect(completesSwipe(20, 10, 400)).toBe(false);
    expect(completesSwipe(-150, 100, 400)).toBe(false);
  });
});

/** Three tabs with the second one open, and a finger on it. */
function render(tab: number) {
  vi.stubGlobal('watch', watch);
  vi.stubGlobal('innerWidth', 400);
  const shown = ref(tab);
  const active = ref<number | null>(tab);
  const seen: number[] = [];
  const page = mount(
    defineComponent(() => {
      const el = ref<HTMLElement | null>(null);
      useTabSlide(el, {
        shown,
        active,
        show: async (to) => {
          shown.value = to;
          seen.push(to);
        },
        open: (to) => (active.value = to)
      });
      return () => h('main', { ref: el }, [h('p', 'Milk'), h('input')]);
    }),
    { attachTo: document.body }
  );
  Object.defineProperty(page.element, 'clientWidth', { value: 400 });
  const fire = (type: string, target: Element, x: number, y: number) => {
    const point = { clientX: x, clientY: y, target };
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { touches: type === 'touchend' ? [] : [point], changedTouches: [point] });
    target.dispatchEvent(event);
    return event;
  };
  const swipe = async (from: [number, number], to: [number, number], selector = 'p') => {
    await flushPromises();
    const target = page.get(selector).element;
    fire('touchstart', target, ...from);
    // The finger rests, so only the distance counts.
    const move = fire('touchmove', target, ...to);
    await flushPromises();
    const { tabSlide: during } = document.documentElement.dataset;
    const held = document.documentElement.hasAttribute('data-tab-held');
    const late = vi.spyOn(Event.prototype, 'timeStamp', 'get').mockReturnValue(1e9);
    fire('touchend', target, ...to);
    late.mockRestore();
    // The end of the slide and the clean-up after it.
    await flushPromises();
    await flushPromises();
    return { prevented: move.defaultPrevented, during, held };
  };
  return { swipe, shown, active, seen };
}

/** What useTabSlide needs of the browser's view transitions, finishing as soon as it is skipped. */
function fakeTransitions() {
  const cancel = vi.fn();
  const animate = vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => ({
    finished: Promise.resolve(),
    cancel
  }));
  const skipTransition = vi.fn();
  Object.assign(document, {
    getAnimations: () => [],
    startViewTransition: (update: () => Promise<void>) => {
      const ready = Promise.resolve().then(update);
      const finished = new Promise<void>((done) => skipTransition.mockImplementation(() => done()));
      return { ready, finished, skipTransition };
    }
  });
  document.documentElement.animate = animate as never;
  return { animate, cancel, skipTransition };
}

describe('swiping between tabs', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    delete (document as Partial<Document>).startViewTransition;
  });

  it('holds the transition under the finger, then finishes it from there and opens the tab', async () => {
    const { animate, cancel, skipTransition } = fakeTransitions();
    const { swipe, shown, active } = render(1);
    const result = await swipe([300, 200], [100, 210]);

    expect(result).toEqual({ prevented: true, during: 'next', held: true });
    expect(animate.mock.calls.map(([frames, o]) => [o.pseudoElement, ...frames.map((f) => f.transform)])).toEqual([
      ['::view-transition-old(tab-pager)', 'translateX(-50%)', 'translateX(-100%)'],
      ['::view-transition-new(tab-pager)', 'translateX(50%)', 'translateX(0%)']
    ]);
    expect(skipTransition).toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(2);
    expect([shown.value, active.value]).toEqual([2, 2]);
    expect(document.documentElement.dataset.tabSlide).toBeUndefined();
  });

  it('goes back when let go too early', async () => {
    const { animate } = fakeTransitions();
    const { swipe, shown, active, seen } = render(1);
    await swipe([100, 200], [160, 200]);
    expect(animate.mock.calls[1]![0].map((f) => f.transform)).toEqual(['translateX(-85%)', 'translateX(-100%)']);
    expect(seen).toEqual([0, 1]);
    expect([shown.value, active.value]).toEqual([1, 1]);
  });

  it('just changes the tab where the browser has no view transitions', async () => {
    const { swipe, shown, active } = render(1);
    await swipe([100, 200], [300, 200]);
    expect([shown.value, active.value]).toEqual([0, 0]);
  });

  it('leaves scrolling, typing, the edge of the screen and the last tab alone', async () => {
    const { swipe, seen } = render(2);
    expect((await swipe([200, 100], [170, 400])).prevented).toBe(false);
    expect((await swipe([100, 200], [300, 200], 'input')).prevented).toBe(false);
    expect((await swipe([10, 200], [300, 200])).prevented).toBe(false);
    expect((await swipe([300, 200], [100, 200])).prevented).toBe(false);
    expect(seen).toEqual([]);
  });
});
