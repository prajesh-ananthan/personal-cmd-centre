import type { NormalizedEvent } from '@pcc/shared';
import { formatDateParts } from '../utils/dates';

interface SchedulePanelProps {
  windowDays: string[];
  events: NormalizedEvent[];
  dayIndex: number;
  onChangeDayIndex: (idx: number) => void;
}

function eventsForDate(events: NormalizedEvent[], date: string): NormalizedEvent[] {
  return events
    .filter((e) =>
      e.allDay
        ? e.date <= date && (e.exclusiveEnd ? e.exclusiveEnd > date : e.date === date)
        : e.date === date,
    )
    .sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return a.startIso.localeCompare(b.startIso);
    });
}

export function SchedulePanel({
  windowDays,
  events,
  dayIndex,
  onChangeDayIndex,
}: SchedulePanelProps) {
  const safeIndex = Math.min(Math.max(0, dayIndex), Math.max(0, windowDays.length - 1));
  const activeDay = windowDays[safeIndex] ?? windowDays[0] ?? '';
  const dayEvents = activeDay ? eventsForDate(events, activeDay) : [];

  return (
    <section id="scheduleSection" className="card" aria-labelledby="calendarHeading">
      <div className="card-head">
        <div>
          <h2 id="calendarHeading" className="card-title">
            Schedule
          </h2>
          <p className="card-sub">
            {activeDay
              ? formatDateParts(activeDay, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })
              : ''}
          </p>
        </div>
        <a
          className="text-link"
          href="https://calendar.google.com/calendar/u/0/r"
          target="_blank"
          rel="noopener noreferrer"
        >
          Google Calendar ↗
        </a>
      </div>

      <div className="day-strip" role="group" aria-label="Select agenda date">
        {windowDays.map((date, idx) => {
          const hasEvents = eventsForDate(events, date).length > 0;
          return (
            <button
              key={date}
              type="button"
              className={`day-btn${hasEvents ? '' : ' empty-dot'}`}
              aria-pressed={idx === safeIndex}
              aria-label={formatDateParts(date, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
              onClick={() => onChangeDayIndex(idx)}
            >
              <span>{formatDateParts(date, { weekday: 'short' })}</span>
              <b>{date.slice(-2)}</b>
              <i aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <div className="event-list">
        {dayEvents.length === 0 ? (
          <div className="empty-state">Clear day — nothing scheduled.</div>
        ) : (
          dayEvents.map((event) => (
            <div key={event.id} className={`event-card${event.allDay ? ' all-day' : ''}`}>
              <div className="event-bar" aria-hidden="true" />
              <div className="event-time">{event.allDay ? 'All day' : event.startTime}</div>
              <div className="row-text">
                <div className="row-title">{event.title}</div>
                <div className="row-meta">
                  {event.allDay
                    ? event.calendarName
                    : `${event.startTime}–${event.endTime} · ${event.calendarName}`}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="card-footer">
        <span>View only · Edit events in Calendar</span>
        <a
          className="text-link"
          href="https://calendar.google.com/calendar/u/0/r/eventedit"
          target="_blank"
          rel="noopener noreferrer"
        >
          + New event ↗
        </a>
      </div>
    </section>
  );
}
