import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, onMounted, ref } from 'vue';
import { useTabSwipe } from '../../app/composables/useTabSwipe';
import { completesSwipe, dragAxis, neighbourTab } from '~~/utils/tab-swipe';

describe('swipe rules', () => {
  it('knows the tab beside each page, and stays put in recipes and editors', () => {
    expect([neighbourTab('/home', 'prev'), neighbourTab('/home', 'next')]).toEqual([undefined, '/shop']);
    expect([neighbourTab('/shop/', 'prev'), neighbourTab('/shop', 'next')]).toEqual(['/home', '/cook']);
    expect([neighbourTab('/cook/recipes', 'prev'), neighbourTab('/cook', 'next')]).toEqual(['/shop', undefined]);
    for (const path of ['/cook/recipes/new', '/cook/recipes/1/edit', '/settings'])
      expect(neighbourTab(path, 'prev')).toBeUndefined();
  });

  it('takes a drag as sideways only when it clearly is', () => {
    expect(dragAxis(5, 5)).toBeNull();
    expect(dragAxis(20, 5)).toBe('x');
    expect(dragAxis(20, 18)).toBe('y');
  });

  it('switches after a third of the width, or on a quick flick', () => {
    expect(completesSwipe(-150, 900, 400)).toBe(true);
    expect(completesSwipe(60, 100, 400)).toBe(true);
    expect(completesSwipe(60, 900, 400)).toBe(false);
    expect(completesSwipe(20, 10, 400)).toBe(false);
  });
});

function render(path: string) {
  const navigateTo = vi.fn(async (_path: string) => {});
  vi.stubGlobal('useRoute', () => ({ path }));
  vi.stubGlobal('useNuxtApp', () => ({ hook: () => () => {} }));
  vi.stubGlobal('navigateTo', navigateTo);
  vi.stubGlobal('onMounted', onMounted);
  vi.stubGlobal('innerWidth', 400);
  const page = mount(
    defineComponent(() => {
      const el = ref<HTMLElement | null>(null);
      useTabSwipe(el);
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
    const target = page.get(selector).element;
    fire('touchstart', target, ...from);
    const move = fire('touchmove', target, ...to);
    const during = (page.element as HTMLElement).style.transform;
    fire('touchend', target, ...to);
    await flushPromises();
    return { prevented: move.defaultPrevented, during };
  };
  return { navigateTo, swipe, page };
}

describe('swiping a page', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('follows the finger and opens the next tab', async () => {
    const { swipe, navigateTo } = render('/shop');
    expect(await swipe([300, 200], [100, 210])).toEqual({ prevented: true, during: 'translateX(-200px)' });
    expect(navigateTo).toHaveBeenCalledWith('/cook');
    await swipe([100, 200], [300, 210]);
    expect(navigateTo).toHaveBeenLastCalledWith('/home');
    expect(document.documentElement.dataset.tabSwipe).toBeUndefined();
  });

  it('only gives a little where there is no tab, and springs back', async () => {
    const { swipe, navigateTo, page } = render('/home');
    expect((await swipe([100, 200], [300, 200])).during).toBe('translateX(40px)');
    expect(navigateTo).not.toHaveBeenCalled();
    expect((page.element as HTMLElement).style.transform).toBe('');
  });

  it('leaves scrolling, typing and the edge of the screen alone', async () => {
    const { swipe, navigateTo } = render('/shop');
    expect((await swipe([200, 100], [170, 400])).prevented).toBe(false);
    expect((await swipe([300, 200], [100, 200], 'input')).prevented).toBe(false);
    expect((await swipe([10, 200], [300, 200])).prevented).toBe(false);
    expect(navigateTo).not.toHaveBeenCalled();
  });
});
