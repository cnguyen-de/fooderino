export type SwipeDirection = 'prev' | 'next';

/** Movement below this many pixels is still a tap. */
const SLOP = 10;
/** Touches this close to the screen's edge belong to the phone's own back gesture. */
const EDGE = 24;
/** Part of the width a slow drag has to cover. */
const DISTANCE = 0.3;
/** A flick counts sooner: at least this far, at this speed. */
const FLICK_DISTANCE = 40;
const FLICK_SPEED = 0.4;

/** Which of the main tabs a page belongs to, on the pages where a swipe may leave it. Editors are not among them. */
const PAGES: Record<string, number> = { '/home': 0, '/shop': 1, '/cook': 2, '/cook/recipes': 2, '/cook/history': 2 };
export const TAB_PATHS = ['/home', '/shop', '/cook'] as const;

/** The tab beside the current page, or undefined at either end and on pages a swipe does not leave. */
export function neighbourTab(path: string, direction: SwipeDirection): string | undefined {
  const index = PAGES[path.replace(/(.)\/$/, '$1')];
  return index === undefined ? undefined : TAB_PATHS[index + (direction === 'next' ? 1 : -1)];
}

export const startsAtEdge = (x: number, width: number) => x < EDGE || x > width - EDGE;

/** What a finger that moved this far is doing. Anything not clearly sideways stays a scroll. */
export function dragAxis(dx: number, dy: number): 'x' | 'y' | null {
  if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.5 ? 'x' : 'y';
}

export const directionOf = (dx: number): SwipeDirection => (dx < 0 ? 'next' : 'prev');

/** Whether letting go here switches tabs. `ms` is how long the finger was down. */
export function completesSwipe(dx: number, ms: number, width: number): boolean {
  const distance = Math.abs(dx);
  return distance >= width * DISTANCE || (distance >= FLICK_DISTANCE && distance / Math.max(ms, 1) >= FLICK_SPEED);
}
