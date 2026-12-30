import { useState } from 'react';
import type { NormalizedEvent } from '@pcc/shared';
import { formatDateParts } from '../utils/dates';

interface SchedulePanelProps {
  windowDays: string[];
  events: NormalizedEvent[];
  timezone: string;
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

export function SchedulePanel({ windowDays, events, timezone }: SchedulePanelProps) {
  const [dayIndex, setDayIndex] = useState(0);
  const activeDay = windowDays[dayIndex] ?? windowDays[0] ?? '';
  const dayEvents = activeDay ? eventsForDate(events, activeDay) : [];

  return (
    <section className="panel" aria-labelledby="calendarHeading">
      <div className="row">
        <div className="provider">
          <span className="provider-icon calendar" aria-hidden="true">
            ▦
          </span>
          <div>
            <h2 id="calendarHeading">My schedule</h2>
            <p className="sub">Google Calendar · {timezone}</p>
          </div>
        </div>
        <span className="pill good">READ-ONLY</span>
      </div>

      <div className="calendar-control">
        <button
          type="button"
          aria-label="Previous day"
          disabled={dayIndex === 0}
          onClick={() => setDayIndex((i) => Math.max(0, i - 1))}
        >
          ←
        </button>
        <strong>
          {activeDay
            ? formatDateParts(activeDay, { weekday: 'short', day: 'numeric', month: 'short' })
            : ''}
        </strong>
        <button
          type="button"
          aria-label="Next day"
          disabled={dayIndex >= windowDays.length - 1}
          onClick={() => setDayIndex((i) => Math.min(windowDays.length - 1, i + 1))}
        >
          →
        </button>
      </div>

      <div className="weekstrip" role="group" aria-label="Select agenda date">
        {windowDays.map((date, idx) => {
          const hasEvents = eventsForDate(events, date).length > 0;
          return (
            <button
              key={date}
              type="button"
              aria-pressed={idx === dayIndex}
              aria-label={formatDateParts(date, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
              onClick={() => setDayIndex(idx)}
            >
              <span>{formatDateParts(date, { weekday: 'short' })}</span>
              <b>{date.slice(-2)}</b>
              {hasEvents && <i aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <div>
        {dayEvents.length === 0 ? (
          <div className="empty">No events in your selected calendars for this day.</div>
        ) : (
          dayEvents.map((event) => (
            <div key={event.id} className="event-row">
              <div className="event-time">{event.allDay ? 'ALL DAY' : event.startTime}</div>
              <div className={`event-main${event.allDay ? ' all-day' : ''}`}>
                <div className="event-title">{event.title}</div>
                <div className="event-meta">
                  {event.allDay
                    ? `${event.calendarName} · All day`
                    : `${event.calendarName} · ${event.startTime}–${event.endTime}`}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <p className="source">
        Agenda shows selected calendars, including all-day events. Edit or schedule events in
        Google Calendar.
      </p>
    </section>
  );
}
