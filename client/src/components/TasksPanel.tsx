import type { NormalizedTask, TaskBucket, TaskPriority } from '@pcc/shared';
import { formatDateParts } from '../utils/dates';

interface TasksPanelProps {
  tasks: NormalizedTask[];
  pinnedIds: string[];
  filter: TaskBucket;
  onChangeFilter: (bucket: TaskBucket) => void;
  onTogglePin: (task: NormalizedTask) => void;
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

export function TasksPanel({
  tasks,
  pinnedIds,
  filter,
  onChangeFilter,
  onTogglePin,
}: TasksPanelProps) {
  const todayTasks = tasks.filter((t) => t.bucket === 'today');
  const overdueTasks = tasks.filter((t) => t.bucket === 'overdue');
  const upcomingTasks = tasks.filter((t) => t.bucket === 'upcoming');

  const visibleTasks = (
    filter === 'today' ? todayTasks : filter === 'overdue' ? overdueTasks : upcomingTasks
  )
    .slice()
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) || PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority],
    );

  return (
    <section id="tasksSection" className="card" aria-labelledby="tasksHeading">
      <div className="card-head">
        <div>
          <h2 id="tasksHeading" className="card-title">
            Tasks
          </h2>
          <p className="card-sub">From TickTick</p>
        </div>
        <a
          className="text-link"
          href="https://ticktick.com/webapp/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Open TickTick ↗
        </a>
      </div>

      <div className="segment" role="group" aria-label="Task filter">
        <button
          type="button"
          aria-pressed={filter === 'today'}
          onClick={() => onChangeFilter('today')}
        >
          Today ({todayTasks.length})
        </button>
        <button
          type="button"
          aria-pressed={filter === 'overdue'}
          onClick={() => onChangeFilter('overdue')}
        >
          Overdue ({overdueTasks.length})
        </button>
        <button
          type="button"
          aria-pressed={filter === 'upcoming'}
          onClick={() => onChangeFilter('upcoming')}
        >
          Next 7d ({upcomingTasks.length})
        </button>
      </div>

      <div>
        {visibleTasks.length === 0 ? (
          <div className="empty-state">All clear in this list.</div>
        ) : (
          visibleTasks.map((task) => {
            const isPinned = pinnedIds.includes(task.id);
            const dateLabel = formatDateParts(task.dueDate, { day: 'numeric', month: 'short' });
            const dueDisplay =
              task.bucket === 'today'
                ? 'Today'
                : task.bucket === 'overdue'
                  ? `Overdue · ${dateLabel}`
                  : dateLabel;

            return (
              <div key={task.id} className="task-row">
                <span
                  className={`prio-dot ${task.priority}`}
                  aria-hidden="true"
                  title={
                    task.priority === 'none'
                      ? 'Normal priority'
                      : `${task.priority[0]?.toUpperCase()}${task.priority.slice(1)} priority`
                  }
                />
                <div className="row-text">
                  <div className="row-title">{task.title}</div>
                  <div className="row-meta">
                    <span className={task.bucket === 'overdue' ? 'overdue-text' : undefined}>
                      {dueDisplay}
                    </span>
                    {task.dueTime ? ` · ${task.dueTime}` : ''}
                    {task.projectName ? ` · ${task.projectName}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="star-btn"
                  aria-pressed={isPinned}
                  aria-label={`${isPinned ? 'Remove from Top 3' : 'Pin to Top 3'}: ${task.title}`}
                  title={isPinned ? 'Remove from Top 3' : 'Pin to Top 3'}
                  onClick={() => onTogglePin(task)}
                >
                  {isPinned ? '★' : '☆'}
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="card-footer">
        <span>Tap ☆ to pin up to 3 priorities</span>
        <a
          className="text-link"
          href="https://ticktick.com/webapp/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Check off in TickTick ↗
        </a>
      </div>
    </section>
  );
}
