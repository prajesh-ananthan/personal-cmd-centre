import { useEffect, useMemo, useState } from 'react';
import type {
  AuthUser,
  DashboardResponse,
  NormalizedCalendar,
  NormalizedTask,
  PinnedPriority,
  SourceHealth,
  TaskBucket,
} from '@pcc/shared';
import { api, ApiError } from './api/client';
import { MOCK_DASHBOARD } from './data/mockDashboard';
import { Header } from './components/Header';
import { HeroPanel } from './components/HeroPanel';
import { TasksPanel } from './components/TasksPanel';
import { SchedulePanel } from './components/SchedulePanel';
import { PrioritiesPanel } from './components/PrioritiesPanel';
import { SettingsModal } from './components/SettingsModal';
import { LoginView } from './components/LoginView';
import { getTimezoneLabel } from './utils/dates';

function getInitialTheme(): 'dark' | 'light' {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

const CONNECT_URLS: Record<SourceHealth['provider'], string> = {
  ticktick: '/auth/ticktick/connect',
  google_calendar: '/auth/google/calendar/connect',
};

type AuthState = 'checking' | 'unauthenticated' | 'authenticated' | 'mock_preview';

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme);
  const [authState, setAuthState] = useState<AuthState>('checking');
  const [authError, setAuthError] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [dashboard, setDashboard] = useState<DashboardResponse>(MOCK_DASHBOARD);
  const [timezone, setTimezone] = useState(MOCK_DASHBOARD.timezone);
  const [calendars, setCalendars] = useState<NormalizedCalendar[]>(MOCK_DASHBOARD.calendars);
  const [priorities, setPriorities] = useState<PinnedPriority[]>(MOCK_DASHBOARD.priorities);
  const [taskFilter, setTaskFilter] = useState<TaskBucket>('today');
  const [scheduleDayIndex, setScheduleDayIndex] = useState(0);
  const [pinMessage, setPinMessage] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('pcc-theme', theme);
    } catch {
      // Ignore storage errors in restricted contexts.
    }
    const meta = document.getElementById('theme-color-meta');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#111214' : '#f6f5f1');
  }, [theme]);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const { user: currentUser } = await api.getMe();
        if (!active) return;
        const data = await api.getDashboard();
        if (!active) return;
        setUser(currentUser);
        setDashboard(data);
        setTimezone(data.timezone);
        setCalendars(data.calendars);
        setPriorities(data.priorities);
        if (data.lastAutoCleared?.length) {
          setPinMessage(
            `Cleared completed priority: ${data.lastAutoCleared.map((c) => c.title).join(', ')}.`,
          );
        }
        setAuthState('authenticated');

        // Smart refresh: if backend served stale cached data (>5 min), refresh in background
        if (data.needsRefresh) {
          setIsRefreshing(true);
          try {
            const fresh = await api.refreshDashboard();
            if (!active) return;
            setDashboard(fresh);
            setTimezone(fresh.timezone);
            setCalendars(fresh.calendars);
            setPriorities(fresh.priorities);
          } finally {
            if (active) setIsRefreshing(false);
          }
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          setAuthState('unauthenticated');
        } else {
          setAuthError('Unable to reach the server right now. Please try again in a moment.');
          setAuthState('unauthenticated');
        }
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const includedCalendarIds = useMemo(
    () => new Set(calendars.filter((c) => c.included).map((c) => c.id)),
    [calendars],
  );

  const visibleEvents = useMemo(
    () =>
      authState === 'mock_preview'
        ? dashboard.events.filter((e) => includedCalendarIds.has(e.calendarId))
        : dashboard.events,
    [authState, dashboard.events, includedCalendarIds],
  );

  const sources = useMemo(
    () =>
      authState === 'mock_preview'
        ? dashboard.sources.map((src) =>
            src.provider === 'google_calendar'
              ? {
                  ...src,
                  lastSuccessAt: dashboard.generatedAt,
                  summaryLine: `${includedCalendarIds.size} selected calendar${includedCalendarIds.size === 1 ? '' : 's'} checked`,
                }
              : { ...src, lastSuccessAt: dashboard.generatedAt },
          )
        : dashboard.sources,
    [authState, dashboard.generatedAt, dashboard.sources, includedCalendarIds.size],
  );

  if (authState === 'checking') {
    return (
      <main className="login-wrap">
        <div />
        <section className="login-card" style={{ padding: '24px' }}>
          <div className="app-mark" aria-hidden="true">
            ☀
          </div>
          <p style={{ margin: 0 }}>Loading your day…</p>
        </section>
      </main>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <LoginView
        theme={theme}
        errorMessage={authError}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onPreviewOffline={
          import.meta.env.DEV
            ? () => {
                setDashboard(MOCK_DASHBOARD);
                setTimezone(MOCK_DASHBOARD.timezone);
                setCalendars(MOCK_DASHBOARD.calendars);
                setPriorities(MOCK_DASHBOARD.priorities);
                setAuthState('mock_preview');
              }
            : undefined
        }
      />
    );
  }

  const dueCount = dashboard.tasks.filter((t) => t.bucket === 'today').length;
  const overdueCount = dashboard.tasks.filter((t) => t.bucket === 'overdue').length;
  const todayEventsCount = visibleEvents.filter((e) =>
    e.allDay
      ? e.date <= dashboard.today &&
        (e.exclusiveEnd ? e.exclusiveEnd > dashboard.today : e.date === dashboard.today)
      : e.date === dashboard.today,
  ).length;

  const pinnedIds = priorities.map((p) => p.taskId);
  const sourcesNeedingAction = sources.filter(
    (s) => s.status === 'auth_expired' || s.status === 'error' || s.status === 'disconnected',
  );
  const hasAttentionNeeded = sourcesNeedingAction.length > 0;

  async function persistPriorities(next: PinnedPriority[], successMsg: string) {
    const previous = priorities;
    setPriorities(next);
    setPinMessage(successMsg);

    if (authState === 'authenticated') {
      try {
        await api.savePriorities(next);
      } catch {
        setPriorities(previous);
        setPinMessage('Couldn’t save your priorities. Please try again.');
      }
    }
  }

  function handleTogglePin(task: NormalizedTask) {
    if (priorities.some((p) => p.taskId === task.id)) {
      void persistPriorities(
        priorities.filter((p) => p.taskId !== task.id),
        'Removed from today’s Top 3.',
      );
      return;
    }
    if (priorities.length >= 3) {
      setPinMessage('Top 3 is full — remove one before pinning another.');
      return;
    }
    const next: PinnedPriority[] = [
      ...priorities,
      {
        taskId: task.id,
        provider: task.provider,
        pinnedAt: new Date().toISOString(),
        snapshot: {
          title: task.title,
          dueDate: task.dueDate,
          dueTime: task.dueTime,
          priority: task.priority,
        },
      },
    ];
    void persistPriorities(next, 'Pinned to today’s Top 3.');
  }

  function handleMovePriority(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= priorities.length) return;
    const next = priorities.slice();
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    void persistPriorities(next, `Moved priority to #${target + 1}.`);
  }

  function handleRemovePriority(taskId: string) {
    void persistPriorities(
      priorities.filter((p) => p.taskId !== taskId),
      'Removed from today’s Top 3.',
    );
  }

  async function handleRefresh() {
    setIsRefreshing(true);
    try {
      if (authState === 'authenticated') {
        const data = await api.refreshDashboard();
        setDashboard(data);
        setTimezone(data.timezone);
        setCalendars(data.calendars);
        setPriorities(data.priorities);
      } else {
        await new Promise((resolve) => window.setTimeout(resolve, 350));
        setDashboard((cur) => ({ ...cur, generatedAt: new Date().toISOString() }));
      }
    } finally {
      setIsRefreshing(false);
    }
  }

  async function handleChangeTimezone(nextTz: string) {
    const prevTz = timezone;
    setTimezone(nextTz);
    if (authState === 'authenticated') {
      try {
        await api.updateTimezone(nextTz);
        const data = await api.getDashboard();
        setDashboard(data);
      } catch {
        setTimezone(prevTz);
      }
    }
  }

  async function handleToggleCalendar(calendarId: string) {
    const next = calendars.map((c) =>
      c.id === calendarId ? { ...c, included: !c.included } : c,
    );
    setCalendars(next);

    if (authState === 'authenticated') {
      const selectedIds = next.filter((c) => c.included).map((c) => c.id);
      setIsRefreshing(true);
      try {
        const data = await api.saveCalendarSelection(selectedIds);
        setDashboard(data);
        setCalendars(data.calendars);
      } finally {
        setIsRefreshing(false);
      }
    }
  }

  async function handleResetCalendars() {
    setCalendars((current) => current.map((c) => ({ ...c, included: c.googleSelected })));
    if (authState === 'authenticated') {
      setIsRefreshing(true);
      try {
        const data = await api.saveCalendarSelection(null);
        setDashboard(data);
        setCalendars(data.calendars);
      } finally {
        setIsRefreshing(false);
      }
    }
  }

  async function handleLogout() {
    if (authState === 'authenticated') {
      await api.logout();
    }
    setUser(null);
    setSettingsOpen(false);
    setAuthState('unauthenticated');
  }

  function handleJumpToTasks(bucket: 'today' | 'overdue') {
    setTaskFilter(bucket);
    document.getElementById('tasksSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleJumpToScheduleToday() {
    setScheduleDayIndex(0);
    document
      .getElementById('scheduleSection')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <main className="wrap">
      <Header
        theme={theme}
        isRefreshing={isRefreshing}
        generatedAt={dashboard.generatedAt}
        timezone={timezone}
        hasAttentionNeeded={hasAttentionNeeded}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onRefresh={() => void handleRefresh()}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {sourcesNeedingAction.length > 0 ? (
        <div className="sync-alert" role="status">
          <span>
            <strong>Heads up:</strong>{' '}
            {sourcesNeedingAction.map((s) => s.label).join(' and ')}{' '}
            {sourcesNeedingAction.length === 1 ? 'needs' : 'need'} attention. Your saved view is
            still shown below.
          </span>
          <div className="sync-alert-actions">
            {authState === 'authenticated'
              ? sourcesNeedingAction.map((s) => (
                  <a key={s.provider} className="pill-action" href={CONNECT_URLS[s.provider]}>
                    {s.connected ? `Reconnect ${s.label}` : `Connect ${s.label}`}
                  </a>
                ))
              : null}
          </div>
        </div>
      ) : null}

      <HeroPanel
        today={dashboard.today}
        timezone={timezone}
        summary={dashboard.heroSummary}
        dueCount={dueCount}
        overdueCount={overdueCount}
        todayEventsCount={todayEventsCount}
        onJumpToTasks={handleJumpToTasks}
        onJumpToScheduleToday={handleJumpToScheduleToday}
      />

      <PrioritiesPanel
        priorities={priorities}
        message={pinMessage}
        onMove={handleMovePriority}
        onRemove={handleRemovePriority}
      />

      <div className="main-grid">
        <SchedulePanel
          windowDays={dashboard.windowDays}
          events={visibleEvents}
          dayIndex={scheduleDayIndex}
          onChangeDayIndex={setScheduleDayIndex}
        />
        <TasksPanel
          tasks={dashboard.tasks}
          pinnedIds={pinnedIds}
          filter={taskFilter}
          onChangeFilter={setTaskFilter}
          onTogglePin={handleTogglePin}
        />
      </div>

      <footer className="footer">
        <span>My Day · {getTimezoneLabel(timezone)}</span>
        <span>{authState === 'mock_preview' ? 'Sample preview' : 'Synced across devices'}</span>
      </footer>

      <SettingsModal
        open={settingsOpen}
        timezone={timezone}
        calendars={calendars}
        sources={sources}
        user={user}
        showConnectButtons={authState === 'authenticated'}
        onClose={() => setSettingsOpen(false)}
        onChangeTimezone={(tz) => void handleChangeTimezone(tz)}
        onToggleCalendar={(id) => void handleToggleCalendar(id)}
        onResetCalendars={() => void handleResetCalendars()}
        onLogout={() => void handleLogout()}
      />
    </main>
  );
}
