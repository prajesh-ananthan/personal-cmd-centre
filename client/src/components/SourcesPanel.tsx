import type { SourceHealth } from '@pcc/shared';
import { formatTimestamp } from '../utils/dates';

interface SourcesPanelProps {
  sources: SourceHealth[];
  timezone: string;
}

const STATUS_META: Record<SourceHealth['status'], { label: string; className: string }> = {
  live: { label: 'LIVE', className: 'pill good' },
  stale: { label: 'STALE', className: 'pill warn' },
  auth_expired: { label: 'AUTH EXPIRED', className: 'pill bad' },
  error: { label: 'ERROR', className: 'pill bad' },
  disconnected: { label: 'NOT CONNECTED', className: 'pill warn' },
};

export function SourcesPanel({ sources, timezone }: SourcesPanelProps) {
  const allLive = sources.length > 0 && sources.every((s) => s.status === 'live');

  return (
    <section className="panel full" aria-labelledby="integrationsHeading">
      <div className="row">
        <div>
          <h2 id="integrationsHeading">Connected sources</h2>
          <p className="sub">Freshness and access are visible at all times.</p>
        </div>
        <span className={allLive ? 'pill good' : 'pill warn'}>
          {allLive ? 'ALL SOURCES HEALTHY' : 'ATTENTION NEEDED'}
        </span>
      </div>

      <div className="provider-grid">
        {sources.map((src) => {
          const meta = STATUS_META[src.status];
          const icon = src.provider === 'ticktick' ? '✓' : '▦';

          return (
            <article key={src.provider} className="provider-card">
              <div className="row">
                <h3>
                  {icon} {src.label}
                </h3>
                <span className={meta.className}>{meta.label}</span>
              </div>
              <div className="statusline">
                Last verified read: {formatTimestamp(src.lastSuccessAt, timezone)}
                <br />
                {src.summaryLine}
                <br />
                Scope: {src.scopeLabel}
                {src.errorMessage ? (
                  <>
                    <br />
                    <span style={{ color: 'var(--danger)' }}>{src.errorMessage}</span>
                  </>
                ) : null}
              </div>
              <a className="btn" href={src.manageUrl} target="_blank" rel="noopener noreferrer">
                {src.provider === 'ticktick' ? 'Manage tasks ↗' : 'Manage schedule ↗'}
              </a>
            </article>
          );
        })}
      </div>

      <p className="source">
        Phase 1 runs with typed mock data. Live OAuth sync with Google Calendar and TickTick is
        wired in Phases 3 and 4.
      </p>
    </section>
  );
}
