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
import TeacherProfile from "./pages/teacher/Profile";
import TeacherSettings from "./pages/teacher/Settings";
import TaskConstructor from "./pages/teacher/TaskConstructor";
import Materials from "./pages/teacher/Materials";
import Textbooks from "./pages/teacher/Textbooks";
import Phrases from "./pages/teacher/Phrases";
import StudentSession from "./pages/StudentSession";
import StudentCabinet from "./pages/student/Cabinet";
import OnboardingAnalysis from "./pages/student/OnboardingAnalysis";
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
      <Route path="/student/onboarding/analysis" element={<OnboardingAnalysis />} />

      {/* Teacher — guarded */}
      <Route element={<RequireRole role="teacher"><Outlet /></RequireRole>}>
        <Route path="/teacher/library" element={<TeacherLibrary />} />
        <Route path="/teacher/board" element={<TeacherBoard />} />
        <Route path="/teacher/live/:runId" element={<TeacherLive />} />
        <Route path="/teacher/roster" element={<TeacherRoster />} />
        <Route path="/teacher/profile" element={<TeacherProfile />} />
        <Route path="/teacher/stats" element={<TeacherStats />} />
        <Route path="/teacher/task-editor" element={<TaskConstructor />} />
        <Route path="/teacher/materials" element={<Materials />} />
        <Route path="/teacher/textbooks" element={<Textbooks />} />
        <Route path="/teacher/phrases" element={<Phrases />} />
        <Route path="/teacher/schedule" element={<TeacherSchedule />} />
        <Route path="/teacher/settings" element={<TeacherSettings />} />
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
