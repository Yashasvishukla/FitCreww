import { describe, expect, it } from 'vitest';
import { getMobileNavigation, getVisibleNavLinks } from './network-nav-client';

describe('role navigation', () => {
  it('limits organization admins to organization features', () => {
    expect(getVisibleNavLinks(['OrgAdmin']).map((link) => link.label)).toEqual(['Organizations', 'Clients', 'Account']);
  });
  it('gives clients a path back to their own progress', () => {
    expect(getVisibleNavLinks(['Client']).map(link => link.href)).toEqual(['/clients', '/nutrition', '/profile']);
  });
  it('keeps the primary coaching destinations stable for owners with other roles', () => {
    const urls = getVisibleNavLinks(['OwnerAdmin', 'OrgAdmin', 'Coach']).map(link => link.href);
    expect(urls.slice(0, 3)).toEqual(['/dashboard', '/clients', '/training']);
    expect(new Set(urls).size).toEqual(urls.length);
  });
  it('shows Overview only to owner admins', () => {
    expect(getVisibleNavLinks(['OwnerAdmin']).map((link) => link.label)).toContain('Overview');
    expect(getVisibleNavLinks(['Coach']).map((link) => link.label)).not.toContain('Overview');
    expect(getVisibleNavLinks(['Client']).map((link) => link.label)).not.toContain('Overview');
  });
  it('gives coaches access to collections but not coach management', () => {
    const labels = getVisibleNavLinks(['Coach']).map((link) => link.label);
    expect(labels).toContain('Payments');
    expect(labels).not.toContain('Coaches');
    expect(labels).toContain('Earnings');
  });
  it('uses task-based labels for all owner destinations', () => {
    expect(getVisibleNavLinks(['OwnerAdmin']).map(link => link.label)).toEqual([
      'Overview', 'Clients', 'Training', 'Nutrition', 'Coaches', 'Organizations', 'Payments', 'Earnings', 'Account',
    ]);
  });
});

describe('mobile navigation', () => {
  it('keeps daily workflows in the owner tab bar and groups the remaining destinations', () => {
    const { tabs, more } = getMobileNavigation(['OwnerAdmin']);
    expect(tabs.map(link => link.label)).toEqual(['Overview', 'Clients', 'Training', 'Nutrition']);
    expect(more.map(link => [link.group, link.label])).toEqual([
      ['Team', 'Coaches'], ['Team', 'Organizations'], ['Finance', 'Payments'], ['Finance', 'Earnings'],
    ]);
  });
  it('keeps the organization workspace in reach for organization admins who also coach', () => {
    const { tabs, more } = getMobileNavigation(['OrgAdmin', 'Coach']);
    expect(tabs.map(link => link.label)).toEqual(['Organizations', 'Clients', 'Training', 'Nutrition']);
    expect(more.map(link => link.label)).toEqual(['Payments', 'Earnings']);
  });
  it('uses direct links for smaller client and organization workspaces', () => {
    expect(getMobileNavigation(['Client']).tabs.map(link => link.label)).toEqual(['My progress', 'Nutrition', 'Account']);
    expect(getMobileNavigation(['OrgAdmin']).more).toHaveLength(0);
  });
});

it('keeps all authorized destinations reachable without crowding the tab bar', () => {
  const roles = ['OwnerAdmin', 'Coach', 'OrgAdmin', 'Client'] as const;
  for (let mask = 1; mask < 1 << roles.length; mask++) {
    const assigned = roles.filter((_, index) => mask & (1 << index));
    const { tabs, more } = getMobileNavigation(assigned);
    expect(tabs.length + Number(more.length > 0)).toBeLessThanOrEqual(5);
    expect(more.every(link => link.group)).toBe(true);
    const destinations = [...tabs, ...more].map(link => link.href);
    if (!destinations.includes('/profile')) destinations.push('/profile');
    expect(destinations.sort()).toEqual(getVisibleNavLinks(assigned).map(link => link.href).sort());
  }
});
