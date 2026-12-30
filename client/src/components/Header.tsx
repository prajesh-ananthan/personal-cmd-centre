import type { AuthUser } from '@pcc/shared';

interface HeaderProps {
  theme: 'dark' | 'light';
  isRefreshing: boolean;
  user?: AuthUser | null;
  onToggleTheme: () => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onLogout?: () => void;
}

export function Header({
  theme,
  isRefreshing,
  user,
  onToggleTheme,
  onRefresh,
  onOpenSettings,
  onLogout,
}: HeaderProps) {
  const isDark = theme === 'dark';

  return (
    <header className="header">
      <div className="identity">
        <div className="logo" aria-hidden="true">
          J/
        </div>
        <div>
          <span className="brand">Personal Command Centre</span>
          <div className="eyebrow">
            {user ? `Signed in · ${user.email}` : 'Personal OS · one daily workspace'}
          </div>
        </div>
      </div>

      <div className="header-actions">
        <button
          type="button"
          className="header-btn"
          onClick={onRefresh}
          disabled={isRefreshing}
          aria-label="Refresh tasks and calendar"
        >
          <span className={isRefreshing ? 'spin' : undefined} aria-hidden="true">
            ↻
          </span>
          {isRefreshing ? 'Syncing…' : 'Refresh'}
        </button>

        <button
          type="button"
          className="header-btn"
          onClick={onOpenSettings}
          aria-label="Open settings"
        >
          <span aria-hidden="true">⚙</span> Settings
        </button>

        {onLogout ? (
          <button
            type="button"
            className="header-btn"
            onClick={onLogout}
            aria-label="Sign out"
          >
            Sign out
          </button>
        ) : null}

        <button
          type="button"
          className="toggle"
          role="switch"
          aria-label="Dark mode"
          aria-checked={isDark}
          onClick={onToggleTheme}
        >
          <span aria-hidden="true">{isDark ? '☾ Dark' : '☀ Light'}</span>
          <span className="track" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
