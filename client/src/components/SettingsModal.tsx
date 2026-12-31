import { useEffect } from 'react';
import type { AuthUser, NormalizedCalendar, SourceHealth } from '@pcc/shared';
import { COMMON_TIMEZONES, formatTimestamp } from '../utils/dates';

interface SettingsModalProps {
  open: boolean;
  timezone: string;
  calendars: NormalizedCalendar[];
  sources: SourceHealth[];
  user?: AuthUser | null;
  showConnectButtons?: boolean;
  onClose: () => void;
  onChangeTimezone: (tz: string) => void;
  onToggleCalendar: (calendarId: string) => void;
  onResetCalendars: () => void;
  onLogout?: () => void;
}

const CONNECT_URLS: Record<SourceHealth['provider'], string> = {
  ticktick: '/auth/ticktick/connect',
  google_calendar: '/auth/google/calendar/connect',
};

const FRIENDLY_STATUS: Record<SourceHealth['status'], { label: string; className: string }> = {
  live: { label: 'Connected', className: 'status-chip' },
  stale: { label: 'Updating soon', className: 'status-chip warn' },
  auth_expired: { label: 'Sign in needed', className: 'status-chip warn' },
  error: { label: 'Sync issue', className: 'status-chip bad' },
  disconnected: { label: 'Not connected', className: 'status-chip warn' },
};

export function SettingsModal({
  open,
  timezone,
  calendars,
  sources,
  user,
  showConnectButtons = false,
  onClose,
  onChangeTimezone,
  onToggleCalendar,
  onResetCalendars,
  onLogout,
}: SettingsModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settingsTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal">
        <div className="modal-head">
          <h2 id="settingsTitle">Settings &amp; Apps</h2>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close settings"
          >
            ×
          </button>
        </div>

        <div className="modal-section first">
          <h3 className="modal-section-title">Connected Apps</h3>
          {sources.map((src) => {
            const statusMeta = FRIENDLY_STATUS[src.status];
            const needsConnect = !src.connected || src.status === 'auth_expired';
            const subtitle =
              src.provider === 'ticktick' ? 'Tasks (view only)' : 'Events (view only)';

            return (
              <div key={src.provider} className="conn-row">
                <div style={{ minWidth: 0 }}>
                  <strong>{src.label}</strong>
                  <div className="conn-meta">
                    {subtitle}
                    {src.lastSuccessAt
                      ? ` · Synced ${formatTimestamp(src.lastSuccessAt, timezone)}`
                      : ''}
                  </div>
                </div>

                {showConnectButtons && needsConnect ? (
                  <a className="pill-action primary" href={CONNECT_URLS[src.provider]}>
                    {src.connected ? 'Reconnect' : 'Connect'}
                  </a>
                ) : (
                  <span className={statusMeta.className}>{statusMeta.label}</span>
                )}
              </div>
            );
          })}
        </div>

        <div className="modal-section">
          <div className="row" style={{ marginBottom: 8 }}>
            <h3 className="modal-section-title" style={{ margin: 0 }}>
              Visible Calendars
            </h3>
            <button type="button" className="link-btn" onClick={onResetCalendars}>
              Reset defaults
            </button>
          </div>
          {calendars.length === 0 ? (
            <div className="conn-meta">Connect Google Calendar to choose calendars.</div>
          ) : (
            <div className="cal-list">
              {calendars.map((cal) => (
                <label key={cal.id} className="cal-item">
                  <input
                    type="checkbox"
                    checked={cal.included}
                    onChange={() => onToggleCalendar(cal.id)}
                  />
                  <span
                    className="cal-dot"
                    style={{ background: cal.backgroundColor ?? 'var(--accent)' }}
                    aria-hidden="true"
                  />
                  <span className="cal-name">
                    {cal.summary}
                    {cal.primary ? ' (Primary)' : ''}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="modal-section">
          <label className="modal-section-title" htmlFor="tzSelect" style={{ display: 'block' }}>
            Time Zone
          </label>
          <select
            id="tzSelect"
            value={timezone}
            onChange={(e) => onChangeTimezone(e.target.value)}
          >
            {COMMON_TIMEZONES.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
          </select>
        </div>

        {onLogout ? (
          <div className="modal-section row">
            <span className="conn-meta">{user ? user.email : 'Signed in with Google'}</span>
            <button type="button" className="signout-btn" onClick={onLogout}>
              Sign out
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
