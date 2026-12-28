import { Brand } from '../design';
import { LoadingStatus } from '../loading-ui';

export default function WorkspaceLoading() {
  return <main className="dashboard-page">
    <div className="app-bar"><Brand /></div>
    <LoadingStatus className="workspace-loading-status">Loading workspace…</LoadingStatus>
    <div className="workspace-placeholder" aria-busy="true">
      <div className="workspace-placeholder-title" aria-hidden="true" />
      <div className="surface workspace-placeholder-panel" aria-hidden="true">
        <span /><span /><span />
      </div>
    </div>
  </main>;
}
