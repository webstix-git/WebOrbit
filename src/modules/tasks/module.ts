import { lazy } from "react";
import { CalendarCheck, ListChecks, ListTodo } from "lucide-react";
import { defineModule } from "@/platform/modules/define";

const TasksPage = lazy(() => import("./pages/list"));
const NewTask = lazy(() => import("./pages/new"));
const TaskDetail = lazy(() => import("./pages/detail"));
const TaskLists = lazy(() => import("./pages/lists"));

/** Tasks & Time (P2, docs/product/tasks-scope.md): tasks, day plans, timer, billable and overrun, late work. */
export default defineModule({
  id: "tasks",
  name: "Tasks & Time",
  description: "Tasks, day plans, timer, billable and overrun",
  icon: ListTodo,
  layer: "internal",
  sort: 15,
  permissions: ["view", "create", "edit", "delete", "set_billable", "manage_settings"],
  areas: {
    admin: {
      permission: "tasks.view",
      pages: [
        { path: "", component: TasksPage, nav: { label: "Tasks", icon: CalendarCheck } },
        { path: "new", component: NewTask, permission: "tasks.create" },
        {
          path: "lists",
          component: TaskLists,
          permission: "tasks.manage_settings",
          nav: { label: "Task lists", icon: ListChecks, permission: "tasks.manage_settings" },
        },
        { path: ":id", component: TaskDetail },
      ],
    },
  },
  settings: {
    daily_capacity_minutes: {
      type: "number",
      label: "Working day (minutes)",
      help: "A person's day; Today shows planned and logged time against it.",
      default: 480,
      scope: "brand",
      min: 60,
      max: 1440,
    },
    timer_auto_stop_hour: {
      type: "number",
      label: "Stop forgotten timers at (hour, 0–23)",
      help: "Timers still running at this hour (the person's time) stop by themselves; any timer stops after 12 hours.",
      default: 21,
      scope: "brand",
      min: 0,
      max: 23,
    },
  },
});
