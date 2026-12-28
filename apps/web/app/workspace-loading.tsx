'use client';

import { usePathname } from 'next/navigation';
import { PageLoading, type LoadingPage } from './page-loading';

const destinations: Readonly<Partial<Record<string, LoadingPage>>> = {
  '/dashboard': 'dashboard',
  '/dashboard/exceptions': 'exceptions',
  '/clients': 'clients',
  '/training': 'training',
  '/taning': 'training',
  '/nutrition': 'nutrition',
  '/coaches': 'coaches',
  '/organizations': 'organizations',
  '/money': 'money',
  '/earnings': 'earnings',
  '/profile': 'profile',
  '/platform/tenants': 'tenants',
  '/sign-in': 'signIn',
  '/invite/accept': 'invite',
};

export function WorkspaceLoading() {
  const pathname = usePathname().replace(/\/$/, '');
  const page = destinations[pathname] ?? (pathname.startsWith('/clients/') ? 'client' : 'workspace');
  return <PageLoading page={page} />;
}
