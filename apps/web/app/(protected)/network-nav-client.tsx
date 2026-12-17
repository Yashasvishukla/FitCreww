'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef } from 'react';
import type { PrincipalAssignment } from '@fitcrew/application';
import { Brand, Icon, Initials, type IconName } from '../design';
import { Dropdown } from './dropdown';

type AppRole = PrincipalAssignment['role'];
const moreGroups = ['Team', 'Finance'] as const;
type NavLink = {
  href: string;
  label: string;
  icon: IconName;
  roles: readonly AppRole[];
  group?: typeof moreGroups[number];
  description?: string;
};
const links: readonly NavLink[] = [
  { href: '/dashboard', label: 'Overview', icon: 'overview', roles: ['OwnerAdmin'] },
  { href: '/clients', label: 'Clients', icon: 'people', roles: ['OwnerAdmin', 'Coach', 'OrgAdmin'] },
  { href: '/training', label: 'Training', icon: 'dumbbell', roles: ['OwnerAdmin', 'Coach'] },
  { href: '/nutrition', label: 'Nutrition', icon: 'food', roles: ['OwnerAdmin', 'Coach', 'Client'] },
  { href: '/coaches', label: 'Coaches', icon: 'person', roles: ['OwnerAdmin'], group: 'Team', description: 'Roster, invitations and terms' },
  { href: '/organizations', label: 'Organizations', icon: 'building', roles: ['OwnerAdmin', 'OrgAdmin'], group: 'Team', description: 'Partners and coach assignments' },
  { href: '/money', label: 'Payments', icon: 'wallet', roles: ['OwnerAdmin', 'Coach'], group: 'Finance', description: 'Client collections and payment history' },
  { href: '/earnings', label: 'Earnings', icon: 'revenue', roles: ['OwnerAdmin', 'Coach'], group: 'Finance', description: 'Coach payouts and payslips' },
  { href: '/profile', label: 'Account', icon: 'person', roles: ['OwnerAdmin', 'Coach', 'OrgAdmin', 'Client'] },
];

export function getVisibleNavLinks(roles: readonly AppRole[]): readonly NavLink[] {
  const visible = links.filter(link => link.roles.some(role => roles.includes(role)));
  if (roles.includes('OrgAdmin') && !roles.includes('OwnerAdmin')) {
    visible.sort((a, b) => Number(b.href === '/organizations') - Number(a.href === '/organizations'));
  }
  if (roles.includes('Client') && !visible.some(link => link.href === '/clients')) {
    visible.unshift({ href: '/clients', label: 'My progress', icon: 'overview', roles: ['Client'] });
  }
  return visible;
}

export function getMobileNavigation(roles: readonly AppRole[], visible = getVisibleNavLinks(roles)): {
  tabs: readonly NavLink[]; more: readonly NavLink[];
} {
  const sections = visible.filter(link => link.href !== '/profile');
  if (sections.length <= 4) return { tabs: visible, more: [] };

  const tabs = sections.filter(link => !link.group || (link.href === '/organizations' && !roles.includes('OwnerAdmin')));
  return { tabs, more: sections.filter(link => !tabs.includes(link)) };
}

export function NetworkNavClient({ roles, tenantId, signOutAction, name }: {
  roles: readonly AppRole[]; tenantId?: string; signOutAction: () => Promise<void>; name?: string | null;
}) {
  const pathname = usePathname();
  const sheet = useRef<HTMLDialogElement>(null);
  const sheetId = useId();
  const visible = getVisibleNavLinks(roles);
  const sections = visible.filter(link => link.href !== '/profile');
  const account = visible.find(link => link.href === '/profile');
  const { tabs, more } = getMobileNavigation(roles, visible);
  const isActive = (link: NavLink) => pathname === link.href || pathname.startsWith(link.href + '/');
  const activeMore = more.find(isActive);
  const hrefFor = (path: string) => tenantId ? path + '?tenantId=' + encodeURIComponent(tenantId) : path;
  const navItem = (link: NavLink, icon = false) =>
    <Link aria-current={isActive(link) ? 'page' : undefined} href={hrefFor(link.href)} key={link.href}>
      {icon && <span className="nav-icon"><Icon name={link.icon} /></span>}<span>{link.label}</span>
    </Link>;
  const signOut = <form action={signOutAction}><button type="submit"><Icon name="logout" />Sign out</button></form>;

  useEffect(() => {
    const desktop = window.matchMedia('(width > 1060px)');
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) sheet.current?.close();
    };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  return <>
    <div className="app-bar">
      <Link className="home-link" href={hrefFor('/dashboard')}><Brand /></Link>
      <nav className="desktop-links" aria-label="Primary navigation">
        {sections.map(link => navItem(link))}
      </nav>
      <Dropdown label="Account menu" trigger={<><Initials name={name ?? ''} /><Icon name="down" size={15} /></>}>
        {name && <strong>{name}</strong>}
        {account && navItem(account, true)}
        <Link href="/dashboard"><Icon name="building" />Workspaces</Link>
        {signOut}
      </Dropdown>
    </div>
    {!!tabs.length && <nav className="phone-tabs" aria-label="Primary navigation">
      {tabs.map(link => navItem(link, true))}
      {!!more.length && <button aria-haspopup="dialog" aria-controls={sheetId} type="button"
        aria-label={activeMore ? `More, current page ${activeMore.label}` : undefined}
        className={activeMore ? 'current' : undefined}
        onClick={() => sheet.current?.showModal()}><span className="nav-icon"><Icon name="more" /></span><span>More</span></button>}
    </nav>}
    {!!more.length && <dialog className="nav-sheet" id={sheetId} ref={sheet} aria-labelledby={`${sheetId}-title`}
      onClick={e => { if (e.target === e.currentTarget) sheet.current?.close(); }}>
      <div className="nav-sheet-content">
        <header className="sheet-heading">
          <h2 id={`${sheetId}-title`}>More</h2>
          <button onClick={() => sheet.current?.close()} type="button" aria-label="Close menu"><Icon name="close" /></button>
        </header>
        {moreGroups.map(group => {
          const groupLinks = more.filter(link => link.group === group);
          return groupLinks.length > 0 && <section className="nav-sheet-group" key={group}>
            <h3>{group}</h3>
            {groupLinks.map(link => <Link href={hrefFor(link.href)} key={link.href} aria-current={isActive(link) ? 'page' : undefined}
              onClick={() => sheet.current?.close()}>
              <span className="nav-icon"><Icon name={link.icon} /></span>
              <span><strong>{link.label}</strong><small>{link.description}</small></span>
              <Icon name={isActive(link) ? 'check' : 'right'} size={16} />
            </Link>)}
          </section>;
        })}
      </div>
    </dialog>}
  </>;
}
