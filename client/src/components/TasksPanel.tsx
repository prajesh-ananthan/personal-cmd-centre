import { useState } from 'react';
import type { NormalizedTask, TaskBucket, TaskPriority } from '@pcc/shared';
import { formatDateParts } from '../utils/dates';

interface TasksPanelProps {
  tasks: NormalizedTask[];
  pinnedIds: string[];
  onTogglePin: (task: NormalizedTask) => void;
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

export function TasksPanel({ tasks, pinnedIds, onTogglePin }: TasksPanelProps) {
  const [filter, setFilter] = useState<TaskBucket>('today');

  const todayTasks = tasks.filter((t) => t.bucket === 'today');
  const overdueTasks = tasks.filter((t) => t.bucket === 'overdue');
  const upcomingTasks = tasks.filter((t) => t.bucket === 'upcoming');

  const visibleTasks = (
    filter === 'today' ? todayTasks : filter === 'overdue' ? overdueTasks : upcomingTasks
  )
    .slice()
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority]);

  return (
    <section className="panel" aria-labelledby="tasksHeading">
      <div className="row">
        <div className="provider">
          <span className="provider-icon" aria-hidden="true">
            ✓
          </span>
          <div>
            <h2 id="tasksHeading">My tasks</h2>
            <p className="sub">TickTick · source of truth</p>
          </div>
        </div>
        <span className="pill good">READ-ONLY</span>
      </div>

      <div className="filters" role="group" aria-label="Task filter">
        <button
          type="button"
          aria-pressed={filter === 'today'}
          onClick={() => setFilter('today')}
        >
          Today ({todayTasks.length})
        </button>
        <button
          type="button"
          aria-pressed={filter === 'overdue'}
          onClick={() => setFilter('overdue')}
        >
          Overdue ({overdueTasks.length})
        </button>
        <button
          type="button"
          aria-pressed={filter === 'upcoming'}
          onClick={() => setFilter('upcoming')}
        >
          Upcoming ({upcomingTasks.length})
        </button>
      </div>

      <div>
        {visibleTasks.length === 0 ? (
          <div className="empty">No tasks in this filter.</div>
        ) : (
          visibleTasks.map((task) => {
            const isPinned = pinnedIds.includes(task.id);
            const dateLabel = formatDateParts(task.dueDate, { day: 'numeric', month: 'short' });
            const prefix =
              task.bucket === 'overdue' ? 'Overdue' : task.bucket === 'today' ? 'Today' : 'Due';
            const priorityLabel =
              task.priority === 'none'
                ? 'No priority'
                : `${task.priority[0]?.toUpperCase()}${task.priority.slice(1)} priority`;

            return (
              <div key={task.id} className="task-row">
                <span className={`flag ${task.priority}`} aria-hidden="true" />
                <div className="task-main">
                  <div className="task-title">{task.title}</div>
                  <div className="task-meta">
                    {prefix} · {dateLabel}
                    {task.dueTime ? ` · ${task.dueTime}` : ''} · {priorityLabel}
                    {task.projectName ? ` · ${task.projectName}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="pin"
                  aria-pressed={isPinned}
                  aria-label={`${isPinned ? 'Remove priority' : 'Pin priority'}: ${task.title}`}
                  onClick={() => onTogglePin(task)}
                >
                  {isPinned ? '★' : '☆'}
                </button>
              </div>
            );
          })
        )}
      </div>

      <p className="source">
        Pin up to three tasks to your priorities with ☆. Due dates and task completion remain
        managed in TickTick.
      </p>
    </section>
  );
}
