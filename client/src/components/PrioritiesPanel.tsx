import type { PinnedPriority } from '@pcc/shared';
import { formatDateParts } from '../utils/dates';

interface PrioritiesPanelProps {
  priorities: PinnedPriority[];
  message: string;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (taskId: string) => void;
}

export function PrioritiesPanel({ priorities, message, onMove, onRemove }: PrioritiesPanelProps) {
  return (
    <section className="panel full" aria-labelledby="priorityHeading">
      <div className="row">
        <div>
          <h2 id="priorityHeading">My top 3 priorities</h2>
          <p className="sub">
            A synced planning layer, not another task manager. Auto-clears when completed in
            TickTick.
          </p>
        </div>
        <span className="pill">{priorities.length} / 3</span>
      </div>

      <div className="priority-list">
        {priorities.length === 0 ? (
          <div className="empty">Pin up to three tasks using the star next to a task.</div>
        ) : (
          priorities.map((item, idx) => (
            <div key={item.taskId} className="priority-row">
              <span className="rank">{String(idx + 1).padStart(2, '0')}</span>
              <div className="task-main">
                <div className="task-title">{item.snapshot.title}</div>
                <div className="task-meta">
                  Due {formatDateParts(item.snapshot.dueDate, { day: 'numeric', month: 'short' })}
                  {item.snapshot.dueTime ? ` · ${item.snapshot.dueTime}` : ''}
                </div>
              </div>
              <div className="priority-actions">
                <button
                  type="button"
                  aria-label={`Move ${item.snapshot.title} up`}
                  disabled={idx === 0}
                  onClick={() => onMove(idx, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move ${item.snapshot.title} down`}
                  disabled={idx === priorities.length - 1}
                  onClick={() => onMove(idx, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${item.snapshot.title} from priorities`}
                  onClick={() => onRemove(item.taskId)}
                >
                  ×
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <p className="msg" role="status" aria-live="polite">
        {message}
      </p>
      <p className="source">
        Select up to three tasks from any filter. Pins do not mark tasks complete or move due dates
        in TickTick.
      </p>
    </section>
  );
}
