import { Brand, Icon, type IconName } from './design';

const pages = {
  workspace: { label: 'Opening workspace', icon: 'overview' },
  dashboard: { label: 'Loading overview', icon: 'overview' },
  exceptions: { label: 'Loading items that need attention', icon: 'clipboard' },
  clients: { label: 'Loading clients', icon: 'people' },
  client: { label: 'Loading client record', icon: 'person' },
  training: { label: 'Loading training', icon: 'dumbbell' },
  nutrition: { label: 'Loading nutrition', icon: 'food' },
  coaches: { label: 'Loading coaches', icon: 'people' },
  organizations: { label: 'Loading organizations', icon: 'building' },
  money: { label: 'Loading payments', icon: 'wallet' },
  earnings: { label: 'Loading earnings', icon: 'revenue' },
  profile: { label: 'Loading account', icon: 'person' },
  tenants: { label: 'Loading tenant provisioning', icon: 'building' },
  signIn: { label: 'Opening sign-in', icon: 'lock' },
  invite: { label: 'Opening invitation', icon: 'envelope' },
} satisfies Record<string, { label: string; icon: IconName }>;

export type LoadingPage = keyof typeof pages;

export function PageLoading({ page, inline = false }: { page: LoadingPage; inline?: boolean }) {
  const { label, icon } = pages[page];
  const content = (
    <div className="page-loading-status" role="status">
      <span className="page-loading-symbol"><Icon name={icon} size={24} /></span>
      <span>{label}…</span>
    </div>
  );

  return inline ? content : (
    <main className="dashboard-page page-loading-screen">
      <div className="app-bar"><Brand /></div>
      {content}
    </main>
  );
}
