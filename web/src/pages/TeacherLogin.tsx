import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { authApi } from "../api";
import { useSessionStore } from "../stores/session";

export default function TeacherLogin() {
  const nav = useNavigate();
  const loc = useLocation();
  const { auth, setAuth } = useSessionStore();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const from = ((loc.state as { from?: string } | null)?.from || "/teacher/library");

  // Already signed in as a teacher — skip the form.
  useEffect(() => {
    if (auth?.profile.role === "teacher") nav(from, { replace: true });
  }, [auth, from, nav]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !password.trim()) return;
    setLoading(true);
    setError("");
    try {
      const { token, profile } = await authApi.teacherLogin(name, password);
      setAuth({ token, profile });
      nav(from, { replace: true });
    } catch {
      setError("Неверное имя или пароль");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-50 to-surface-100 flex items-center justify-center p-6">
      <motion.form
        onSubmit={submit}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-sm space-y-4"
      >
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-brand-700 tracking-tight">Вход для учителя</h1>
          <p className="text-surface-700 mt-1 text-sm">Введите имя и пароль</p>
        </div>

        <input
          type="text"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Имя"
          className="w-full px-4 py-3 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none text-base"
        />

        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Пароль"
          className="w-full px-4 py-3 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none text-base"
        />

        {error && <p className="text-sm text-rose-600 text-center">{error}</p>}

        <button
          type="submit"
          disabled={loading || !name.trim() || !password.trim()}
          className="w-full py-3.5 rounded-2xl bg-brand-500 text-white font-semibold shadow-card hover:bg-brand-600 active:scale-[0.98] transition-all disabled:opacity-40"
        >
          {loading ? "Входим…" : "Войти"}
        </button>

        <button
          type="button"
          onClick={() => nav("/")}
          className="w-full py-2 text-sm text-surface-700 hover:text-brand-600 transition-colors"
        >
          ← Назад
        </button>

        <div className="text-center text-sm text-surface-700 pt-2">
          Нет аккаунта?{" "}
          <button
            type="button"
            onClick={() => nav("/teacher/register", { state: { from } })}
            className="text-brand-600 hover:text-brand-700 font-medium"
          >
            Зарегистрироваться
          </button>
        </div>
      </motion.form>
    </div>
  );
}
