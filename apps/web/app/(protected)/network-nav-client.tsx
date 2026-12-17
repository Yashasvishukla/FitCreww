'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef } from 'react';
import type { PrincipalAssignment } from '@fitcrew/application';
import { Brand, Icon, Initials, type IconName } from '../design';
import { Dropdown } from './dropdown';

type AppRole = PrincipalAssignment['role'];
type NavLink = { href: string; label: string; icon: IconName; roles: readonly AppRole[] };
const links: readonly NavLink[] = [
  { href: '/dashboard', label: 'Overview', icon: 'overview', roles: ['OwnerAdmin'] },
  { href: '/clients', label: 'Clients', icon: 'people', roles: ['OwnerAdmin', 'Coach', 'OrgAdmin'] },
  { href: '/training', label: 'Training', icon: 'dumbbell', roles: ['OwnerAdmin', 'Coach'] },
  { href: '/nutrition', label: 'Nutrition', icon: 'food', roles: ['OwnerAdmin', 'Coach', 'Client'] },
  { href: '/coaches', label: 'Coaches', icon: 'person', roles: ['OwnerAdmin'] },
  { href: '/organizations', label: 'Organizations', icon: 'building', roles: ['OwnerAdmin', 'OrgAdmin'] },
  { href: '/money', label: 'Money', icon: 'wallet', roles: ['OwnerAdmin', 'Coach'] },
  { href: '/earnings', label: 'Earnings', icon: 'revenue', roles: ['OwnerAdmin', 'Coach'] },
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

export function NetworkNavClient({ roles, tenantId, signOutAction, name }: {
  roles: readonly AppRole[]; tenantId?: string; signOutAction: () => Promise<void>; name?: string | null;
}) {
  const pathname = usePathname();
  const sheet = useRef<HTMLDialogElement>(null);
  const visible = getVisibleNavLinks(roles);
  const sections = visible.filter(link => link.href !== '/profile');
  const account = visible.find(link => link.href === '/profile');
  const tabs = sections.length > 3 ? sections.slice(0, 3) : visible;
  const isActive = (link: NavLink) => pathname === link.href || pathname.startsWith(link.href + '/');
  const hrefFor = (path: string) => tenantId ? path + '?tenantId=' + encodeURIComponent(tenantId) : path;
  const navItem = (link: NavLink, icon = false) =>
    <Link aria-current={isActive(link) ? 'page' : undefined} href={hrefFor(link.href)} key={link.href}
      onClick={() => sheet.current?.close()}>
      {icon && <Icon name={link.icon} />}<span>{link.label}</span>
    </Link>;
  const signOut = <form action={signOutAction}><button type="submit"><Icon name="logout" />Sign out</button></form>;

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
      {sections.length > 3 && <button aria-haspopup="dialog" type="button"
        className={sections.slice(3).some(isActive) ? 'current' : ''}
        onClick={() => sheet.current?.showModal()}><Icon name="more" /><span>More</span></button>}
    </nav>}
    <dialog className="nav-sheet" ref={sheet} aria-label="All navigation"
      onClick={e => { if (e.target === e.currentTarget) sheet.current?.close(); }}>
      <div className="dropdown-items">
        <div className="sheet-heading">Menu<button onClick={() => sheet.current?.close()} type="button" aria-label="Close menu"><Icon name="close" /></button></div>
        {visible.map(link => navItem(link, true))}
        {signOut}
      </div>
    </dialog>
  </>;
}
