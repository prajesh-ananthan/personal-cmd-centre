import { useEffect } from 'react';
import type { NormalizedCalendar } from '@pcc/shared';
import { COMMON_TIMEZONES } from '../utils/dates';

interface SettingsModalProps {
  open: boolean;
  timezone: string;
  calendars: NormalizedCalendar[];
  onClose: () => void;
  onChangeTimezone: (tz: string) => void;
  onToggleCalendar: (calendarId: string) => void;
  onResetCalendars: () => void;
}

export function SettingsModal({
  open,
  timezone,
  calendars,
  onClose,
  onChangeTimezone,
  onToggleCalendar,
  onResetCalendars,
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
        <div className="row">
          <div>
            <h2 id="settingsTitle">Settings</h2>
            <p className="sub">Preferences sync to Firestore once backend is connected.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close settings">
            ×
          </button>
        </div>

        <div className="modal-section">
          <label className="field-label" htmlFor="tzSelect">
            Timezone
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

        <div className="modal-section">
          <div className="row">
            <label className="field-label" style={{ margin: 0 }}>
              Google Calendars
            </label>
            <button type="button" className="link-btn" onClick={onResetCalendars}>
              Reset to Google defaults
            </button>
          </div>
          <p className="sub">Choose which calendars appear in My schedule.</p>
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
        </div>

        <div className="modal-section" style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
