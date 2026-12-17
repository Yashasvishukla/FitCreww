'use client';

import { Icon, Initials } from '../../design';
import { useMemo, useState } from 'react';
import { CoachTermsForm } from './terms-form';

type Coach = {
  engagementId: string;
  partyId: string;
  displayName: string;
  email: string | null;
  validFrom: string;
  commissionRate: string;
  commissionLifespanMonths: number;
};
export function CoachList({ tenantId, coaches }: { tenantId: string; coaches: readonly Coach[] }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const filtered = useMemo(
    () =>
      coaches.filter((coach) =>
        `${coach.displayName} ${coach.email ?? ''}`.toLowerCase().includes(query.toLowerCase().trim()),
      ),
    [coaches, query],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const search = (value: string) => {
    setQuery(value);
    setPage(1);
  };
  return (
    <>
      <div className="directory-toolbar">
        <label className="directory-search">
          <span className="sr-only">Search coaches</span>
          <Icon name="search" size={19} />
          <input
            type="search"
            value={query}
            onChange={(event) => search(event.target.value)}
            placeholder="Search by name or email"
          />
        </label>
      </div>
      {visible.length ? (
        <div className="coach-list">
          {visible.map((coach) => (
            <article className="coach-card" key={coach.engagementId}>
              <div className="coach-identity">
                <Initials name={coach.displayName} />
                <div>
                  <h3>{coach.displayName}</h3>
                  <p>{coach.email ?? 'No email'}</p>
                </div>
              </div>
              <div className="coach-meta">
                <span>Active since</span>
                <strong>
                  {new Date(coach.validFrom).toLocaleDateString('en-GB', {
                    timeZone: 'UTC',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </strong>
              </div>
              <CoachTermsForm
                tenantId={tenantId}
                engagementId={coach.engagementId}
                rate={coach.commissionRate}
                lifespan={coach.commissionLifespanMonths}
              />
            </article>
          ))}
        </div>
      ) : (
        <div className="coach-empty-state">
          <strong>No coaches match that search.</strong>
          <p>Try a different name or email address.</p>
        </div>
      )}
      {filtered.length > pageSize ? (
        <nav className="directory-pagination" aria-label="Coach pages">
          <span>
            Page {page} of {pageCount}
          </span>
          <div>
            <button
              className="pagination-button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page === 1}
            >
              Previous
            </button>
            <button
              className="pagination-button"
              onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              disabled={page === pageCount}
            >
              Next
            </button>
          </div>
        </nav>
      ) : null}
    </>
  );
}
