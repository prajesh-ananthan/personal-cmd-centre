import { formatLongDate, getGreetingForTimezone } from '../utils/dates';

interface HeroPanelProps {
  today: string;
  timezone: string;
  summary: string;
  dueCount: number;
  overdueCount: number;
  todayEventsCount: number;
  onJumpToTasks: (bucket: 'today' | 'overdue') => void;
  onJumpToScheduleToday: () => void;
}

export function HeroPanel({
  today,
  timezone,
  summary,
  dueCount,
  overdueCount,
  todayEventsCount,
  onJumpToTasks,
  onJumpToScheduleToday,
}: HeroPanelProps) {
  const greeting = getGreetingForTimezone(timezone);

  return (
    <section className="hero" aria-label="Daily overview">
      <div className="hero-date">{formatLongDate(today)}</div>
      <h1>{greeting}</h1>
      <p className="hero-summary">{summary}</p>

      <div className="glance-pills" role="group" aria-label="Today at a glance">
        <button
          type="button"
          className="glance-pill"
          onClick={() => onJumpToTasks('today')}
        >
          <span className="count">{dueCount}</span> Due today
        </button>
        <button
          type="button"
          className="glance-pill overdue"
          onClick={() => onJumpToTasks('overdue')}
        >
          <span className="count">{overdueCount}</span> Overdue
        </button>
        <button
          type="button"
          className="glance-pill cal"
          onClick={onJumpToScheduleToday}
        >
          <span className="count">{todayEventsCount}</span> Events today
        </button>
      </div>
    </section>
  );
}
