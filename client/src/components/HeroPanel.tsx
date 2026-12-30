import { formatLongDate, formatTimestamp } from '../utils/dates';

interface HeroPanelProps {
  today: string;
  timezone: string;
  summary: string;
  dueCount: number;
  overdueCount: number;
  todayEventsCount: number;
  upcomingCount: number;
  generatedAt: string;
  isRefreshing: boolean;
  hasStaleSource: boolean;
}

export function HeroPanel({
  today,
  timezone,
  summary,
  dueCount,
  overdueCount,
  todayEventsCount,
  upcomingCount,
  generatedAt,
  isRefreshing,
  hasStaleSource,
}: HeroPanelProps) {
  const pillClass = isRefreshing ? 'pill warn' : hasStaleSource ? 'pill warn' : 'pill good';
  const pillText = isRefreshing
    ? 'SYNCING…'
    : hasStaleSource
      ? `STALE · ${formatTimestamp(generatedAt, timezone)}`
      : `LIVE · ${formatTimestamp(generatedAt, timezone)}`;

  return (
    <section className="panel hero">
      <div className="row">
        <span className="eyebrow">Daily overview</span>
        <span className={pillClass}>{pillText}</span>
      </div>

      <h1>Stay ahead of your day.</h1>
      <div className="date-line">
        {formatLongDate(today)} · {timezone}
      </div>
      <p className="key">{summary}</p>
      <p>
        TickTick owns what needs doing. Google Calendar owns when your time is committed. The
        command centre brings the two together without duplicating them.
      </p>

      <div className="stats" aria-label="Task and event summary">
        <div className="stat up">
          <b>{dueCount}</b>
          <span>Due today · TickTick</span>
        </div>
        <div className="stat over">
          <b>{overdueCount}</b>
          <span>Overdue · TickTick</span>
        </div>
        <div className="stat">
          <b>{todayEventsCount}</b>
          <span>Today&apos;s events</span>
        </div>
        <div className="stat">
          <b>{upcomingCount}</b>
          <span>Tasks in next 7 days</span>
        </div>
      </div>

      <div className="actions">
        <a
          className="btn primary"
          href="https://ticktick.com/webapp/"
          target="_blank"
          rel="noopener noreferrer"
        >
          ✓ Open TickTick ↗
        </a>
        <a
          className="btn"
          href="https://calendar.google.com/calendar/u/0/r"
          target="_blank"
          rel="noopener noreferrer"
        >
          ▦ Open Google Calendar ↗
        </a>
      </div>
    </section>
  );
}
