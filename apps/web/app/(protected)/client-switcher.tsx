'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { ClientListEntry, ClientPage } from '@fitcrew/db';
import { ActivityIndicator, LoadingStatus } from '../loading-ui';
import { Icon, Initials } from '../design';

type Props = { tenantId: string; selected: ClientListEntry; initial: ClientPage };

export function ClientSwitcher({ tenantId, selected, initial }: Props) {
  const router = useRouter();
  const [switching, startTransition] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [results, setResults] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!query && page === 1) {
      setResults(initial);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({ tenantId, page: String(page), pageSize: String(initial.pageSize), q: query });
      try {
        const response = await fetch('/api/clients?' + params, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json() as ClientPage;
        if (!controller.signal.aborted) setResults(data);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, query ? 180 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, page, initial, tenantId]);

  function choose(client: ClientListEntry) {
    dialog.current?.close();
    if (client.clientId !== selected.clientId) {
      startTransition(() => router.push('/nutrition?' + new URLSearchParams({ tenantId, clientId: client.clientId })));
    }
  }
  const totalPages = Math.max(1, Math.ceil(results.total / results.pageSize));

  return <>
    <button className="switch-client" aria-haspopup="dialog" type="button" disabled={switching}
      onClick={() => { dialog.current?.showModal(); dialog.current?.querySelector('input')?.focus(); }}>
      <Initials name={selected.name} /><span>{selected.name}</span>{switching ? <ActivityIndicator /> : <Icon name="down" size={17} />}
    </button>
    <LoadingStatus className="sr-only">{switching ? 'Loading client journal…' : null}</LoadingStatus>
    <dialog className="editor client-options" ref={dialog} aria-labelledby="switch-title">
      <div className="editor-heading">
        <h2 id="switch-title">Choose client</h2>
        <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
      </div>
      <label className="client-switcher-search"><Icon name="search" />
        <span className="sr-only">Search clients</span>
        <input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} placeholder="Search by name" />
      </label>
      <LoadingStatus className="choice-search-status">{loading ? 'Searching…' : null}</LoadingStatus>
      <div className="choice-list" aria-live="polite" aria-busy={loading}>
        {failed ? <p>Couldn’t load clients. Try another search.</p> :
          !results.clients.length ? (loading ? null : <p>No matching clients.</p>) :
          results.clients.map(client => <button type="button" key={client.clientId}
            aria-current={client.clientId === selected.clientId} disabled={loading} onClick={() => choose(client)}>
            <Initials name={client.name} />{client.name}
            {client.clientId === selected.clientId && <Icon name="check" />}
          </button>)}
      </div>
      {totalPages > 1 && <div className="directory-pagination">
        <span>Page {page} of {totalPages}</span>
        <div>
          <button type="button" className="pagination-button" onClick={() => setPage(page - 1)} disabled={loading || page === 1}>Previous</button>
          <button type="button" className="pagination-button" onClick={() => setPage(page + 1)} disabled={loading || page >= totalPages}>Next</button>
        </div>
      </div>}
    </dialog>
  </>;
}
