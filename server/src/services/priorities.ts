import type { AutoClearedNotice, NormalizedTask } from '@pcc/shared';
import type { PrioritiesDoc } from '../db/types.js';

export function reconcilePriorities(
  current: PrioritiesDoc,
  allPendingTasks: NormalizedTask[],
  nowIso: string = new Date().toISOString(),
): { next: PrioritiesDoc; changed: boolean } {
  if (current.items.length === 0) {
    return { next: current, changed: false };
  }

  const pendingById = new Map(allPendingTasks.map((t) => [t.id, t]));
  const kept = [];
  const cleared: AutoClearedNotice[] = [];
  let changed = false;

  for (const item of current.items) {
    const liveTask = pendingById.get(item.taskId);
    if (!liveTask) {
      cleared.push({
        taskId: item.taskId,
        title: item.snapshot.title,
        clearedAt: nowIso,
      });
      changed = true;
      continue;
    }

    const updatedSnapshot = {
      title: liveTask.title,
      dueDate: liveTask.dueDate,
      dueTime: liveTask.dueTime,
      priority: liveTask.priority,
    };

    if (
      updatedSnapshot.title !== item.snapshot.title ||
      updatedSnapshot.dueDate !== item.snapshot.dueDate ||
      updatedSnapshot.dueTime !== item.snapshot.dueTime ||
      updatedSnapshot.priority !== item.snapshot.priority
    ) {
      changed = true;
    }

    kept.push({
      ...item,
      snapshot: updatedSnapshot,
    });
  }

  if (!changed) {
    return { next: current, changed: false };
  }

  return {
    changed: true,
    next: {
      items: kept,
      lastAutoCleared: cleared.length > 0 ? cleared : current.lastAutoCleared,
      updatedAt: nowIso,
    },
  };
}
