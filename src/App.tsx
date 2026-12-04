import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/app-shell";
import TaskCreatePage from "@/pages/task-create";
import WeeklyReportPage from "@/pages/weekly-report";

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Navigate to="/tasks/new" replace />} />
        <Route path="/tasks/new" element={<TaskCreatePage />} />
        <Route path="/reports/weekly" element={<WeeklyReportPage />} />
        <Route path="*" element={<Navigate to="/tasks/new" replace />} />
      </Route>
    </Routes>
  );
}
