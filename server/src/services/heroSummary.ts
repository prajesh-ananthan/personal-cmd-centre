import type {
  NormalizedEvent,
  NormalizedTask,
  PinnedPriority,
  SourceHealth,
} from '@pcc/shared';

export function buildHeroSummary(params: {
  today: string;
  tasks: NormalizedTask[];
  events: NormalizedEvent[];
  priorities: PinnedPriority[];
  sources: SourceHealth[];
}): string {
  const { today, tasks, events, priorities, sources } = params;
  const dueToday = tasks.filter((t) => t.bucket === 'today').length;
  const overdue = tasks.filter((t) => t.bucket === 'overdue').length;
  const todayEvents = events.filter((e) =>
    e.allDay
      ? e.date <= today && (e.exclusiveEnd ? e.exclusiveEnd > today : e.date === today)
      : e.date === today,
  ).length;

  const tt = sources.find((s) => s.provider === 'ticktick');
  const gcal = sources.find((s) => s.provider === 'google_calendar');

  if (!tt?.connected && !gcal?.connected) {
    return 'Connect TickTick and Google Calendar below to see your tasks and schedule in one view.';
  }

  if (tt?.status === 'auth_expired' || gcal?.status === 'auth_expired') {
    const expired = tt?.status === 'auth_expired' ? 'TickTick' : 'Google Calendar';
    return `${expired} needs reconnection — showing your last synced snapshot while the other source stays live.`;
  }

  const eventPhrase =
    todayEvents === 0
      ? 'Clear calendar today'
      : `${todayEvents} event${todayEvents === 1 ? '' : 's'} today`;

  const taskPhrase =
    dueToday === 0 ? 'no tasks due' : `${dueToday} task${dueToday === 1 ? '' : 's'} due`;

  const lead = `${eventPhrase} with ${taskPhrase}.`;

  if (overdue > 0) {
    const pinPhrase =
      priorities.length >= 3
        ? 'Your top 3 priorities are locked in.'
        : 'Then pin up to three priorities.';
    return `${lead} Review ${overdue} overdue item${overdue === 1 ? '' : 's'}. ${pinPhrase}`;
  }

  if (priorities.length >= 3) {
    return `${lead} Your top 3 priorities are locked in.`;
  }

  return `${lead} Pin up to three priorities to stay focused.`;
}
