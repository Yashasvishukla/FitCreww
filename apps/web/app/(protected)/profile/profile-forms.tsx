'use client';

import { PendingButton } from '../../loading-ui';
import { useMemo, useRef, useState } from 'react';

type Organization = { id: string; name: string; status: string };
type Profile = {
  user: { name: string | null; email: string; username: string };
  role: string;
  party: { displayName: string; contact: unknown };
  organizations: Organization[];
  client: { organization: string | null; coach: string | null; status: string } | null;
  coach: { assignedOrganizationCount: number } | null;
};

const PAGE_SIZE = 12;

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'O';
}

export function ProfileForms({ tenantId, profile }: { tenantId: string; profile: Profile }) {
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState<'PATCH' | 'POST' | null>(null);
  const submitting = useRef(false);
  const [organizationQuery, setOrganizationQuery] = useState('');
  const [organizationPage, setOrganizationPage] = useState(1);

  const filteredOrganizations = useMemo(() => {
    const query = organizationQuery.trim().toLowerCase();
    if (!query) return profile.organizations;
    return profile.organizations.filter((organization) => `${organization.name} ${organization.status} ${organization.id}`.toLowerCase().includes(query));
  }, [organizationQuery, profile.organizations]);
  const pageCount = Math.max(1, Math.ceil(filteredOrganizations.length / PAGE_SIZE));
  const currentPage = Math.min(organizationPage, pageCount);
  const visibleOrganizations = filteredOrganizations.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  async function submit(url: string, method: 'PATCH' | 'POST', body: unknown) {
    if (submitting.current) return;
    submitting.current = true;
    setPending(method);
    setStatus('');
    try {
      const response = await fetch(url, {
        method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
      const result = await response.json();
      setStatus(response.ok ? 'Saved successfully.' : (result.error ?? 'Could not save changes.'));
    } catch {
      setStatus('Could not confirm the update. Check your connection and reload before trying again.');
    } finally {
      setPending(null);
      submitting.current = false;
    }
  }

  return <div className="page-grid">
    <section className="surface">
      <div className="section-heading"><div><h2>Personal details</h2></div></div>
      <form className="auth-form" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); void submit('/api/profile', 'PATCH', { tenantId, name: d.get('name') }); }}>
        <label><span>Name</span><input name="name" defaultValue={profile.user.name ?? profile.user.username} required maxLength={120} /></label>
        <label><span>Email</span><input value={profile.user.email} readOnly /></label>

        <PendingButton className="primary-button" disabled={pending !== null} pending={pending === 'PATCH'} pendingLabel="Saving profile…">
          Save profile
        </PendingButton>
      </form>
      <details className="workspace-fold profile-security-heading">
        <summary>Change password</summary>
      <form className="auth-form" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); void submit('/api/profile', 'POST', { currentPassword: d.get('currentPassword'), newPassword: d.get('newPassword') }); }}>
        <label><span>Current password</span><input name="currentPassword" type="password" required autoComplete="current-password" /></label>
        <label><span>New password (12 or more characters)</span><input name="newPassword" type="password" required minLength={12} autoComplete="new-password" /></label>
        <PendingButton className="secondary-button" disabled={pending !== null} pending={pending === 'POST'} pendingLabel="Changing password…">
          Change password
        </PendingButton>
      </form>
      </details>
      <p className="form-status operation-status" role="status">{status}</p>
    </section>

    <section className="surface profile-info-surface">
      <div className="section-heading profile-info-heading"><div><h2>Workspace access</h2></div></div>
      <div className="profile-summary"><div className="profile-avatar" aria-hidden="true">{initials(profile.party.displayName)}</div><div className="profile-summary-copy"><strong>{profile.party.displayName}</strong><span>{profile.user.email}</span></div></div>
      <div className="profile-facts"><div><span>Role</span><strong>{profile.role === 'OwnerAdmin' ? 'Owner' : profile.role === 'OrgAdmin' ? 'Organization admin' : profile.role}</strong></div>{profile.coach?.assignedOrganizationCount ? <div><span>Organization access</span><strong>{profile.coach.assignedOrganizationCount} {profile.coach.assignedOrganizationCount === 1 ? 'organization' : 'organizations'}</strong></div> : null}{!profile.coach && profile.organizations.length ? <div><span>Organizations</span><strong>{profile.organizations.length}</strong></div> : null}{profile.client ? <div><span>Client status</span><strong>{profile.client.status}</strong></div> : null}</div>
      {profile.client ? <div className="profile-context"><p className="eyebrow">Client context</p><div className="profile-context-grid"><div><span>Organization</span><strong>{profile.client.organization ?? 'Direct client'}</strong></div><div><span>Coach</span><strong>{profile.client.coach ?? 'Not assigned'}</strong></div></div></div> : null}

      {profile.coach && profile.coach.assignedOrganizationCount > 0 ? <div className="organization-directory">
        <div className="directory-heading"><div><p className="eyebrow">Access directory</p><h3>Organizations</h3></div><span className="count-label">{filteredOrganizations.length} {filteredOrganizations.length === 1 ? 'result' : 'results'}</span></div>
        {profile.organizations.length > 0 ? <label className="directory-search"><span className="sr-only">Search organizations</span><input value={organizationQuery} onChange={(e) => { setOrganizationQuery(e.target.value); setOrganizationPage(1); }} placeholder="Search organizations" type="search" /></label> : null}
        {visibleOrganizations.length > 0 ? <div className="profile-organization-list" aria-live="polite">{visibleOrganizations.map((org) => <div className="profile-organization-card" key={org.id}><div className="profile-organization-mark" aria-hidden="true">{initials(org.name)}</div><div className="profile-organization-card-copy"><strong title={org.name}>{org.name}</strong></div><span className={`profile-organization-status profile-organization-status-${org.status.toLowerCase()}`}>{org.status}</span></div>)}</div> : <div className="directory-empty"><strong>No organizations found</strong><span>{organizationQuery ? 'Try a different search.' : 'No organization access is available in this workspace.'}</span></div>}
        {pageCount > 1 ? <nav className="directory-pagination" aria-label="Organization pages"><span>Page {currentPage} of {pageCount}</span><div><button type="button" className="pagination-button" disabled={currentPage === 1} onClick={() => setOrganizationPage((page) => Math.max(1, page - 1))}>Previous</button><button type="button" className="pagination-button" disabled={currentPage === pageCount} onClick={() => setOrganizationPage((page) => Math.min(pageCount, page + 1))}>Next</button></div></nav> : null}
      </div> : null}

    </section>
  </div>;
}
