import { prefetch } from "@/platform/data/use-query";
import { api } from "../api";
import { loadLookups } from "./task-form";

/** Cache keys of the task detail screen (per signed-in user). */
export const taskPageKey = (me: string, id: string) => `tasks:detail:${me}:${id}`;
export const taskCommentsKey = (me: string, id: string) => `tasks:comments:${me}:${id}`;
export const taskActivityKey = (me: string, id: string) => `tasks:activity:${me}:${id}`;

/** Everything the task detail screen shows first, in one round of parallel requests. */
export async function loadTaskPage(id: string, me: string) {
  const [task, logs, lookups, timer] = await Promise.all([
    api.task(id),
    api.dayLogs(id),
    loadLookups(),
    api.runningTimer(me),
  ]);
  return { task, logs, lookups, timer };
}

/** Start loading a task's screen (and its tabs) before it is opened, e.g. when the pointer is over it. */
export function prefetchTask(me: string, id: string) {
  prefetch(taskPageKey(me, id), () => loadTaskPage(id, me));
  prefetch(taskCommentsKey(me, id), () => api.comments(id));
  prefetch(taskActivityKey(me, id), () => api.activity(id));
}
