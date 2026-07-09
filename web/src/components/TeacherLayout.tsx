import { NavLink, useNavigate } from "react-router-dom";
import { useSessionStore } from "../stores/session";
import { authApi } from "../api";

type NavItem = {
  to: string;
  icon: string;
  label: string;
  exact?: boolean;
};

const NAV: NavItem[] = [
  { to: "/teacher/library",  icon: "📚",  label: "Библиотека" },
  { to: "/teacher/materials", icon: "📖", label: "Материалы" },
  { to: "/teacher/textbooks", icon: "📑", label: "Учебники" },
  { to: "/teacher/phrases", icon: "✦", label: "Фразы" },
  { to: "/teacher/board",    icon: "🗂",  label: "Редактор" },
  { to: "/teacher/task-editor", icon: "🧩", label: "Конструктор" },
  { to: "/teacher/roster",   icon: "👥",  label: "Ученики" },
  { to: "/teacher/stats",    icon: "📊",  label: "Статистика" },
  { to: "/teacher/schedule", icon: "📅",  label: "Расписание" },
  { to: "/teacher/settings", icon: "⚙️",  label: "Настройки" },
];

type Props = { children: React.ReactNode; title?: React.ReactNode; actions?: React.ReactNode };

export default function TeacherLayout({ children, title, actions }: Props) {
  const nav = useNavigate();
  const { clearAuth, auth } = useSessionStore();

  function logout() {
    // Revoke the token server-side (best-effort), then clear local state and leave.
    authApi.logout().catch(() => {});
    clearAuth();
    nav("/");
  }

  const teacherName = auth?.profile?.name ?? "У";
  const teacherInitial = teacherName.charAt(0).toUpperCase();

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-surface-0">
      {/* Sidebar */}
      <aside className="w-16 hover:w-56 group transition-all duration-200 ease-in-out flex flex-col bg-surface-50 border-r border-surface-200 shrink-0 overflow-hidden z-20">
        {/* Logo */}
        <div className="h-14 flex items-center px-4 shrink-0 border-b border-surface-100">
          <span className="text-2xl shrink-0">👁</span>
          <span className="ml-3 font-bold text-brand-700 opacity-0 group-hover:opacity-100 transition-opacity duration-150 whitespace-nowrap overflow-hidden">
            Метод548
          </span>
        </div>

        {/* Profile */}
        <NavLink
          to="/teacher/profile"
          className="flex items-center px-4 py-3 hover:bg-surface-100 transition-colors border-b border-surface-100"
        >
          <div className="w-8 h-8 rounded-full bg-brand-500/25 flex items-center justify-center text-brand-600 font-bold text-sm shrink-0">
            {teacherInitial}
          </div>
          <div className="ml-3 opacity-0 group-hover:opacity-100 transition-opacity duration-150 overflow-hidden">
            <p className="text-xs font-semibold text-surface-900 whitespace-nowrap">{teacherName}</p>
            <p className="text-[11px] text-surface-700 whitespace-nowrap">Профиль</p>
          </div>
        </NavLink>

        {/* Nav items */}
        <nav className="flex-1 py-2 space-y-0.5 px-2">
          {NAV.map(({ to, icon, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center rounded-xl px-2 py-2.5 transition-colors ${
                  isActive
                    ? "bg-brand-500/15 text-brand-500 shadow-glow"
                    : "text-surface-700 hover:bg-surface-100 hover:text-surface-900"
                }`
              }
            >
              <span className="text-lg w-8 text-center shrink-0">{icon}</span>
              <span className="ml-1 text-sm font-medium opacity-0 group-hover:opacity-100 transition-opacity duration-150 whitespace-nowrap overflow-hidden">
                {label}
              </span>
            </NavLink>
          ))}
        </nav>

        {/* Logout */}
        <div className="px-2 pb-4">
          <button
            onClick={logout}
            className="w-full flex items-center rounded-xl px-2 py-2.5 text-surface-700 hover:bg-rose-500/15 hover:text-rose-300 transition-colors"
          >
            <span className="text-lg w-8 text-center shrink-0">🚪</span>
            <span className="ml-1 text-sm font-medium opacity-0 group-hover:opacity-100 transition-opacity duration-150 whitespace-nowrap overflow-hidden">
              Выйти
            </span>
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Topbar */}
        {(title || actions) && (
          <header className="h-14 flex items-center justify-between px-5 bg-surface-50 border-b border-surface-200 shrink-0">
            {title && <h1 className="font-semibold text-surface-900">{title}</h1>}
            {actions && <div className="flex items-center gap-2">{actions}</div>}
          </header>
        )}

        {/* Content */}
        <main className="flex-1 overflow-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
