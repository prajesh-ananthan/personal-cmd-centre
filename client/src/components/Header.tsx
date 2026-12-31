import { formatTimestamp } from '../utils/dates';

interface HeaderProps {
  theme: 'dark' | 'light';
  isRefreshing: boolean;
  generatedAt: string;
  timezone: string;
  hasAttentionNeeded: boolean;
  onToggleTheme: () => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

export function Header({
  theme,
  isRefreshing,
  generatedAt,
  timezone,
  hasAttentionNeeded,
  onToggleTheme,
  onRefresh,
  onOpenSettings,
}: HeaderProps) {
  const isDark = theme === 'dark';

  const statusText = isRefreshing
    ? 'Updating…'
    : hasAttentionNeeded
      ? `Saved copy · ${formatTimestamp(generatedAt, timezone)}`
      : `Updated ${formatTimestamp(generatedAt, timezone)}`;

  return (
    <header className="topbar">
      <div className="brand-group">
        <div className="app-mark" aria-hidden="true">
          ☀
        </div>
        <div className="brand-stack">
          <span className="brand-name">My Day</span>
          <button
            type="button"
            className="sync-trigger"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="Refresh tasks and calendar"
            title="Tap to refresh"
          >
            <span className={`live-dot${hasAttentionNeeded ? ' warn' : ''}`} aria-hidden="true" />
            <span className={isRefreshing ? 'spin' : undefined} aria-hidden="true">
              ↻
            </span>
            <span>{statusText}</span>
          </button>
        </div>
      </div>

      <div className="icon-group">
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          <span aria-hidden="true">{isDark ? '☀' : '☾'}</span>
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onOpenSettings}
          aria-label="Open settings and connected apps"
          title="Settings & connected apps"
        >
          <span aria-hidden="true">⚙</span>
        </button>
      </div>
    </header>
  );
}
