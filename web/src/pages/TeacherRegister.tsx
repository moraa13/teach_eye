import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { authApi } from "../api";
import { useSessionStore } from "../stores/session";

export default function TeacherRegister() {
  const nav = useNavigate();
  const loc = useLocation();
  const { setAuth } = useSessionStore();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const from = ((loc.state as { from?: string } | null)?.from || "/teacher/library");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !password.trim()) return;
    if (password !== confirmPassword) {
      setError("Пароли не совпадают");
      return;
    }
    if (password.length < 6) {
      setError("Пароль должен содержать минимум 6 символов");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const { token, profile } = await authApi.teacherRegister(name, password);
      setAuth({ token, profile });
      nav(from, { replace: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "";
      if (message.includes("409")) {
        setError("Учитель с таким именем уже существует");
      } else {
        setError("Ошибка регистрации");
      }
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
          <h1 className="text-2xl font-bold text-brand-700 tracking-tight">Регистрация учителя</h1>
          <p className="text-surface-700 mt-1 text-sm">Создайте аккаунт для работы с Метод548</p>
        </div>

        <input
          type="text"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Имя и фамилия"
          className="w-full px-4 py-3 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none text-base"
        />

        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Пароль (мин. 6 символов)"
          className="w-full px-4 py-3 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none text-base"
        />

        <input
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Повторите пароль"
          className="w-full px-4 py-3 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none text-base"
        />

        {error && <p className="text-sm text-rose-600 text-center">{error}</p>}

        <button
          type="submit"
          disabled={loading || !name.trim() || !password.trim()}
          className="w-full py-3.5 rounded-2xl bg-brand-500 text-white font-semibold shadow-card hover:bg-brand-600 active:scale-[0.98] transition-all disabled:opacity-40"
        >
          {loading ? "Регистрация…" : "Зарегистрироваться"}
        </button>

        <div className="text-center text-sm text-surface-700">
          Уже есть аккаунт?{" "}
          <button
            type="button"
            onClick={() => nav("/teacher/login", { state: { from } })}
            className="text-brand-600 hover:text-brand-700 font-medium"
          >
            Войти
          </button>
        </div>

        <button
          type="button"
          onClick={() => nav("/")}
          className="w-full py-2 text-sm text-surface-700 hover:text-brand-600 transition-colors"
        >
          ← На главную
        </button>
      </motion.form>
    </div>
  );
}
