import { Routes, Route, Navigate, Outlet } from "react-router-dom";
import Landing from "./pages/Landing";
import TeacherLogin from "./pages/TeacherLogin";
import TeacherRegister from "./pages/TeacherRegister";
import StudentLogin from "./pages/StudentLogin";
import TeacherLibrary from "./pages/TeacherLibrary";
import TeacherBoard from "./pages/TeacherBoard";
import TeacherLive from "./pages/TeacherLive";
import TeacherRoster from "./pages/teacher/Roster";
import TeacherStats from "./pages/teacher/Stats";
import TeacherSchedule from "./pages/teacher/Schedule";
import TaskEditor from "./pages/teacher/TaskEditor";
import StudentSession from "./pages/StudentSession";
import StudentCabinet from "./pages/student/Cabinet";
import Placeholder from "./pages/teacher/Placeholder";
import RequireRole from "./components/RequireRole";
import FlyingStar from "./components/FlyingStar";

export default function App() {
  return (
    <>
      {/* Global flying-star overlay — shown when any widget awards a bonus star */}
      <FlyingStar />
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/teacher/login" element={<TeacherLogin />} />
      <Route path="/teacher/register" element={<TeacherRegister />} />
      <Route path="/student/login" element={<StudentLogin />} />

      {/* Teacher — guarded */}
      <Route element={<RequireRole role="teacher"><Outlet /></RequireRole>}>
        <Route path="/teacher/library" element={<TeacherLibrary />} />
        <Route path="/teacher/board" element={<TeacherBoard />} />
        <Route path="/teacher/live/:runId" element={<TeacherLive />} />
        <Route path="/teacher/roster" element={<TeacherRoster />} />
        <Route path="/teacher/profile" element={
          <Placeholder icon="👤" title="Профиль" description="Личные данные, аватар, изменение пароля" />
        } />
        <Route path="/teacher/stats" element={<TeacherStats />} />
        <Route path="/teacher/task-editor" element={<TaskEditor />} />
        <Route path="/teacher/schedule" element={<TeacherSchedule />} />
        <Route path="/teacher/settings" element={
          <Placeholder icon="⚙️" title="Настройки" description="Конфигурация сервера, классы, интеграции" />
        } />
      </Route>

      {/* Student — guarded */}
      <Route element={<RequireRole role="student"><Outlet /></RequireRole>}>
        <Route path="/student/cabinet" element={<StudentCabinet />} />
        <Route path="/student/session" element={<StudentSession />} />
      </Route>
      {/* Legacy entry point — send to the login screen. */}
      <Route path="/student" element={<Navigate to="/student/login" replace />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
