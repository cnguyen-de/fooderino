/** Movement below this many pixels is still a tap. */
const SLOP = 10;
/** Touches this close to the screen's edge belong to the phone's own back gesture. */
const EDGE = 24;
/** Part of the width a slow drag has to cover. */
const DISTANCE = 0.3;
/** A flick counts sooner: at least this far, at this speed in pixels per millisecond. */
const FLICK_DISTANCE = 40;
const FLICK_SPEED = 0.4;

export const TAB_PATHS = ['/home', '/shop', '/cook'] as const;
const PAGES: Record<string, number> = { '/home': 0, '/shop': 1, '/cook': 2, '/cook/recipes': 2, '/cook/history': 2 };

export const tidyPath = (path: string) => path.replace(/(.)\/$/, '$1');

/** The tab a page is shown in, or null for a page of its own, such as a recipe or an editor. */
export function tabOf(path: string): number | null {
  return PAGES[tidyPath(path)] ?? null;
}

export const startsAtEdge = (x: number, width: number) => x < EDGE || x > width - EDGE;

/** What a finger that moved this far is doing. Anything not clearly sideways stays a scroll. */
export function dragAxis(dx: number, dy: number): 'x' | 'y' | null {
  if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.5 ? 'x' : 'y';
}

/** Whether letting go here switches tabs. `distance` is towards the new tab; `ms` is how long the finger was down. */
export function completesSwipe(distance: number, ms: number, width: number): boolean {
  return distance >= width * DISTANCE || (distance >= FLICK_DISTANCE && distance / Math.max(ms, 1) >= FLICK_SPEED);
}
