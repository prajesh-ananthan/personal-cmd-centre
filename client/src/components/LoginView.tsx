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
          className="icon-btn"
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={onToggleTheme}
        >
          <span aria-hidden="true">{isDark ? '☀' : '☾'}</span>
        </button>
      </div>

      <section className="login-card" aria-labelledby="loginHeading">
        <div className="app-mark" aria-hidden="true">
          ☀
        </div>

        <h1 id="loginHeading">My Day</h1>
        <p>Your private daily view of TickTick tasks and Google Calendar — calm and in one place.</p>

        {errorMessage ? (
          <div className="login-error" role="alert">
            {errorMessage}
          </div>
        ) : null}

        <a className="pill-action primary login-btn" href="/auth/google/login">
          Sign in with Google
        </a>

        {onPreviewOffline ? (
          <button type="button" className="signout-btn login-btn" onClick={onPreviewOffline}>
            Preview with sample data
          </button>
        ) : null}
      </section>
    </main>
  );
}
