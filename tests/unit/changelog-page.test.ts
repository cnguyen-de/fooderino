import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import Changelog from '../../app/pages/changelog.vue';
import { CHANGELOG } from '~~/utils/changelog';

describe('What’s new page', () => {
  it('shows every change under its day', () => {
    const page = mount(Changelog, { global: { stubs: { NuxtLayout: { template: '<div><slot /></div>' } } } });
    const changes = CHANGELOG.flatMap((r) => [...(r.added ?? []), ...(r.improved ?? []), ...(r.fixed ?? [])]);

    expect(page.findAll('time').map((t) => t.attributes('datetime'))).toEqual(CHANGELOG.map((r) => r.date));
    expect(page.findAll('li p:first-child').map((p) => p.text())).toEqual(changes.map((c) => c.title));
    expect(page.get('time[datetime="2026-12-22"]').text()).toMatch(/22/);
  });

  it('lists each day once, newest first', () => {
    const dates = CHANGELOG.map((r) => r.date);
    expect(dates).toEqual([...new Set(dates)].sort().reverse());
  });
});
