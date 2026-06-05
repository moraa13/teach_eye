import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { authApi, type RosterEntry } from "../api";
import { useSessionStore } from "../stores/session";

export default function StudentLogin() {
  const nav = useNavigate();
  const { auth, setAuth } = useSessionStore();

  const [classes, setClasses] = useState<string[]>([]);
  const [className, setClassName] = useState("");
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [studentId, setStudentId] = useState<number | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Already signed in as a student — skip the form.
  useEffect(() => {
    if (auth?.profile.role === "student") nav("/student/cabinet", { replace: true });
  }, [auth, nav]);

  // Load the class list once.
  useEffect(() => {
    authApi.classes().then((r) => setClasses(r.classes)).catch(() => setClasses([]));
  }, []);

  // Reload the roster whenever the class changes.
  useEffect(() => {
    setStudentId(null);
    setRoster([]);
    if (!className) return;
    authApi.roster(className).then((r) => setRoster(r.students)).catch(() => setRoster([]));
  }, [className]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!studentId || !pin.trim()) return;
    setLoading(true);
    setError("");
    try {
      const { token, profile } = await authApi.studentLogin(studentId, pin);
      setAuth({ token, profile });
      nav("/student/cabinet", { replace: true });
    } catch {
      setError("Неверный PIN");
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
          <h1 className="text-2xl font-bold text-brand-700 tracking-tight">Вход для ученика</h1>
          <p className="text-surface-700 mt-1 text-sm">Выберите класс, имя и введите PIN</p>
        </div>

        {/* Class */}
        <select
          value={className}
          onChange={(e) => setClassName(e.target.value)}
          className="w-full px-4 py-3 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none text-base bg-white"
        >
          <option value="">Класс…</option>
          {classes.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        {/* Name */}
        {className && (
          roster.length > 0 ? (
            <select
              value={studentId ?? ""}
              onChange={(e) => setStudentId(Number(e.target.value) || null)}
              className="w-full px-4 py-3 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none text-base bg-white"
            >
              <option value="">Ваше имя…</option>
              {roster.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          ) : (
            <p className="text-sm text-surface-700 text-center px-2">
              В этом классе пока нет учеников — попросите учителя добавить вас и выдать PIN.
            </p>
          )
        )}

        {/* PIN */}
        {studentId && (
          <input
            inputMode="numeric"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            placeholder="PIN"
            className="w-full px-4 py-3 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none text-base text-center tracking-[0.5em] font-mono"
          />
        )}

        {error && <p className="text-sm text-rose-600 text-center">{error}</p>}

        <button
          type="submit"
          disabled={loading || !studentId || !pin.trim()}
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
      </motion.form>
    </div>
  );
}
