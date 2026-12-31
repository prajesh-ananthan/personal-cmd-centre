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
    <section className="card focus-card" aria-labelledby="priorityHeading">
      <div className="card-head">
        <div>
          <h2 id="priorityHeading" className="card-title">
            Today&apos;s Top 3
          </h2>
          <p className="card-sub">
            Your short list for today — clears automatically once done in TickTick.
          </p>
        </div>
        <span className="count-label">{priorities.length} of 3</span>
      </div>

      <div className="focus-slots">
        {[0, 1, 2].map((slotIdx) => {
          const item = priorities[slotIdx];
          if (!item) {
            return (
              <div key={`empty-${slotIdx}`} className="focus-slot empty">
                <div>
                  <strong>Focus #{slotIdx + 1}</strong>
                  <br />
                  Tap ☆ on any task below to pin it here
                </div>
              </div>
            );
          }

          return (
            <div key={item.taskId} className="focus-slot">
              <div className="focus-slot-top">
                <span className="focus-num" aria-hidden="true">
                  {slotIdx + 1}
                </span>
                <div className="focus-title">{item.snapshot.title}</div>
              </div>
              <div className="focus-foot">
                <span>
                  {formatDateParts(item.snapshot.dueDate, { day: 'numeric', month: 'short' })}
                  {item.snapshot.dueTime ? ` · ${item.snapshot.dueTime}` : ''}
                </span>
                <div className="mini-ctrl-row">
                  <button
                    type="button"
                    className="mini-ctrl"
                    aria-label={`Move ${item.snapshot.title} earlier`}
                    disabled={slotIdx === 0}
                    onClick={() => onMove(slotIdx, -1)}
                    title="Move earlier"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="mini-ctrl"
                    aria-label={`Move ${item.snapshot.title} later`}
                    disabled={slotIdx === priorities.length - 1}
                    onClick={() => onMove(slotIdx, 1)}
                    title="Move later"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="mini-ctrl"
                    aria-label={`Remove ${item.snapshot.title} from Top 3`}
                    onClick={() => onRemove(item.taskId)}
                    title="Unpin"
                  >
                    ×
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <p className="msg" role="status" aria-live="polite">
        {message}
      </p>
    </section>
  );
}
