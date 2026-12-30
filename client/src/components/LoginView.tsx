interface LoginViewProps {
  theme: 'dark' | 'light';
  errorMessage?: string | null;
  onToggleTheme: () => void;
  onPreviewOffline?: () => void;
}

export function LoginView({
  theme,
  errorMessage,
  onToggleTheme,
  onPreviewOffline,
}: LoginViewProps) {
  const isDark = theme === 'dark';

  return (
    <main className="login-wrap">
      <div className="login-topbar">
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

      <section className="panel login-card" aria-labelledby="loginHeading">
        <div className="identity" style={{ marginBottom: 18 }}>
          <div className="logo" aria-hidden="true">
            J/
          </div>
          <div>
            <span className="brand">Personal Command Centre</span>
            <div className="eyebrow">Private workspace · single-user access</div>
          </div>
        </div>

        <h1 id="loginHeading">Sign in to continue.</h1>
        <p className="sub" style={{ marginBottom: 20 }}>
          Access is restricted to the authorized Google account. Tasks and schedules are never
          exposed publicly.
        </p>

        {errorMessage ? (
          <div className="login-error" role="alert">
            {errorMessage}
          </div>
        ) : null}

        <a className="btn primary login-btn" href="/auth/google/login">
          Sign in with Google ↗
        </a>

        {onPreviewOffline ? (
          <button type="button" className="login-btn" onClick={onPreviewOffline}>
            Preview UI with mock data
          </button>
        ) : null}

        <p className="source" style={{ textAlign: 'center' }}>
          Protected by HttpOnly signed session cookies &amp; AES-256-GCM encrypted provider tokens.
        </p>
      </section>
    </main>
  );
}
