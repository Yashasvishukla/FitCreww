'use client';

import { Icon, Initials } from '../../design';
import Link from 'next/link';
import { useMemo, useState } from 'react';

type Client = { clientId: string; name: string; email: string | null; organizationId: string | null; coachName?: string | null; workflowState: string | null; photoConsent?: boolean; subscription?: { billingCadence: 'upfront' | 'monthly'; totalContractValue: string; installmentAmount: string; durationMonths: number; startDate: string; endDate: string; remainingBalance: string; remainingInstallments: number } | null };
type Organization = { id: string; name: string };
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
function shortDate(value: string) { return new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' }).format(new Date(value)); }

export function ClientList({ tenantId, clients, organizations, showTrainingAction }: {
  tenantId: string; clients: readonly Client[]; organizations: readonly Organization[]; showTrainingAction: boolean;
}) {
  const [query, setQuery] = useState(''); const [stage, setStage] = useState('all'); const [page, setPage] = useState(1); const pageSize = 8;
  const [showDetails, setShowDetails] = useState(false);
  const stages = [...new Set(clients.map((client) => client.workflowState ?? 'enrollment'))];
  const filtered = useMemo(() => clients.filter((client) => `${client.name} ${client.email ?? ''} ${client.coachName ?? ''} ${client.workflowState ?? 'enrollment'}`.toLowerCase().includes(query.toLowerCase().trim()) && (stage === 'all' || (client.workflowState ?? 'enrollment') === stage)), [clients, query, stage]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize)); const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const organizationNames = useMemo(() => new Map(organizations.map((organization) => [organization.id, organization.name])), [organizations]);
  const groups = useMemo(() => {
    const direct = visible.filter((client) => !client.organizationId);
    const byOrganization = new Map<string, Client[]>();
    visible.filter((client) => client.organizationId).forEach((client) => {
      const id = client.organizationId as string;
      byOrganization.set(id, [...(byOrganization.get(id) ?? []), client]);
    });
    return [
      ...(direct.length ? [{ id: 'direct', label: 'Direct clients', clients: direct }] : []),
      ...[...byOrganization.entries()].map(([id, groupedClients]) => ({ id, label: organizationNames.get(id) ?? 'Organization clients', clients: groupedClients })).sort((a, b) => a.label.localeCompare(b.label)),
    ];
  }, [organizationNames, visible]);
  const search = (value: string) => { setQuery(value); setPage(1); }; const filter = (value: string) => { setStage(value); setPage(1); };
  return <>
    <div className="directory-toolbar">
      <label className="directory-search">
        <span className="sr-only">Search by client, email, or coach</span>
        <Icon name="search" size={19} />
        <input type="search" value={query} onChange={event => search(event.target.value)} placeholder="Search by name, email or coach" />
      </label>
      <label className="directory-filter">
        <span className="sr-only">Filter clients</span>
        <select value={stage} onChange={event => filter(event.target.value)}>
          <option value="all">All stages</option>
          {stages.map(value => <option key={value} value={value}>{value[0]?.toUpperCase()}{value.slice(1)}</option>)}
        </select>
      </label>
      <button className="secondary-button roster-detail-toggle" type="button" aria-pressed={showDetails}
        onClick={() => setShowDetails(current => !current)}>{showDetails ? 'Hide details' : 'Show details'}</button>
    </div>
    <span className="sr-only" role="status">{filtered.length} clients</span>
    {visible.length ? groups.map(group => {
      const billing = group.clients.some(client => client.photoConsent !== undefined);
      const trainingActions = showTrainingAction && billing;
      return <section className="roster" key={group.id} aria-labelledby={'group-' + group.id}
        data-billing={billing} data-details={showDetails} data-training={trainingActions}>
        <div className="roster-grid roster-columns">
          <h2 id={'group-' + group.id}>{group.label}</h2>
          <span>Coach</span>
          {billing && <><span>Service period</span><span>Payment plan</span><span>Balance</span></>}
          <span>Stage</span>
        </div>
        {group.clients.map(client => {
          const plan = client.subscription;
          const monthly = plan?.billingCadence === 'monthly';
          const status = client.workflowState ?? 'enrollment';
          const profile = `/clients/${client.clientId}?tenantId=${encodeURIComponent(tenantId)}`;
          const training = '/training?' + new URLSearchParams({ tenantId, clientId: client.clientId, log: '1' });
          return <div className="roster-entry" key={client.clientId}>
            <Link className="roster-grid roster-item" href={profile}>
              <span className="roster-person"><Initials name={client.name} />
                <strong>{client.name}{client.email && <small>{client.email}</small>}</strong>
              </span>
              <span className="roster-coach"><span className="compact-label">Coach · </span>{client.coachName ?? 'Unassigned'}</span>
              {client.photoConsent !== undefined && <>
                <span className="roster-plan">{plan ? <>{plan.durationMonths} month{plan.durationMonths === 1 ? '' : 's'}<small>Ends {shortDate(plan.endDate)}</small></> : 'No active plan'}</span>
                <span className="roster-price">{plan ? <>{inr.format(Number(monthly ? plan.installmentAmount : plan.totalContractValue))}<small>{monthly ? 'Monthly' : 'Upfront'}</small></> : '—'}</span>
                <span className="roster-due">{plan ? <>{inr.format(Number(plan.remainingBalance))}<small><span className="compact-label">Balance · </span>{plan.remainingInstallments} left</small></> : '—'}</span>
              </>}
              <span className="roster-stage"><span data-stage={status}>{status}</span>
                {client.photoConsent && <small>Photo consent</small>}
              </span>
              <Icon name="right" size={17} />
            </Link>
            {trainingActions && <Link href={training} className="secondary-button roster-log"
              aria-label={`Log session for ${client.name}`}>
              <Icon name="dumbbell" size={17} />
              <span>Log<span className="roster-log-detail"> session</span></span>
            </Link>}
          </div>;
        })}
      </section>;
    }) : <div className="client-empty-state">
      <strong>No matching clients</strong>
      <button className="secondary-button" onClick={() => { search(''); filter('all'); }}>Clear filters</button>
    </div>}
    {filtered.length > pageSize && <nav className="directory-pagination" aria-label="Client pages">
      <span>Page {page} of {pageCount}</span>
      <div>
        <button className="pagination-button" onClick={() => setPage(page - 1)} disabled={page === 1}>Previous</button>
        <button className="pagination-button" onClick={() => setPage(page + 1)} disabled={page === pageCount}>Next</button>
      </div>
    </nav>}
  </>;
}
