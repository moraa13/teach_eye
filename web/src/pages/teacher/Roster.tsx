import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import TeacherLayout from "../../components/TeacherLayout";
import { authApi, teacherApi, type RosterStudent } from "../../api";

export default function Roster() {
  const [classes, setClasses] = useState<string[]>([]);
  const [className, setClassName] = useState("");
  const [students, setStudents] = useState<RosterStudent[]>([]);
  const [loading, setLoading] = useState(false);

  const [newName, setNewName] = useState("");
  const [importing, setImporting] = useState(false);
  const [importText, setImportText] = useState("");
  // The freshly-issued PIN is shown once, prominently — the teacher must relay it now.
  const [revealedPin, setRevealedPin] = useState<{ name: string; pin: string } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    authApi.classes().then((r) => setClasses(r.classes)).catch(() => {});
  }, []);

  async function load(cls = className) {
    setLoading(true);
    try {
      setStudents(await teacherApi.students(cls || undefined));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(className);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [className]);

  async function addStudent(e: React.FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name || !className) {
      setError("Выберите класс и введите имя");
      return;
    }
    setError("");
    try {
      await teacherApi.createStudent(name, className);
      setNewName("");
      load();
    } catch (err) {
      setError(err instanceof Error && err.message.includes("409") ? "Такой ученик уже есть" : "Не удалось добавить");
    }
  }

  async function issuePin(s: RosterStudent) {
    const r = await teacherApi.setPin(s.id);
    setRevealedPin({ name: r.name, pin: r.pin });
    load();
  }

  async function removeStudent(s: RosterStudent) {
    if (!confirm(`Удалить ученика «${s.name}» из ростера?`)) return;
    await teacherApi.deleteStudent(s.id);
    load();
  }

  async function runImport() {
    // Each line: "Имя Фамилия, 9А"  (class optional — falls back to the selected class).
    const items = importText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [name, cls] = line.split(/[,;\t]/).map((p) => p.trim());
        return { name, class_name: (cls || className).toUpperCase() };
      })
      .filter((it) => it.name && it.class_name);
    if (items.length === 0) return;
    const r = await teacherApi.importStudents(items);
    setImportText("");
    setImporting(false);
    setError(`Импорт: добавлено ${r.created}, пропущено ${r.skipped}`);
    load();
  }

  return (
    <TeacherLayout title="Ученики">
      <div className="max-w-3xl mx-auto p-6 space-y-5">
        {/* PIN reveal banner */}
        <AnimatePresence>
          {revealedPin && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="rounded-2xl bg-brand-50 border border-brand-200 px-5 py-4 flex items-center justify-between"
            >
              <div>
                <p className="text-sm text-surface-700">
                  PIN для <span className="font-semibold text-surface-900">{revealedPin.name}</span> —
                  запишите, он больше не покажется:
                </p>
                <p className="text-3xl font-mono font-bold text-brand-700 tracking-[0.3em] mt-1">
                  {revealedPin.pin}
                </p>
              </div>
              <button
                onClick={() => setRevealedPin(null)}
                className="text-sm text-surface-700 hover:text-surface-900 px-3 py-1.5 rounded-lg hover:bg-white transition-colors"
              >
                Готово
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Controls */}
        <div className="flex items-center gap-3 flex-wrap">
          <select
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            className="px-4 py-2.5 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none bg-white"
          >
            <option value="">Все классы</option>
            {classes.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <form onSubmit={addStudent} className="flex items-center gap-2 flex-1 min-w-[260px]">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={className ? `Новый ученик в ${className}` : "Сначала выберите класс"}
              disabled={!className}
              className="flex-1 px-4 py-2.5 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none disabled:bg-surface-50"
            />
            <button
              type="submit"
              disabled={!className || !newName.trim()}
              className="px-4 py-2.5 rounded-xl bg-brand-500 text-white font-medium hover:bg-brand-600 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              + Добавить
            </button>
          </form>

          <button
            onClick={() => setImporting((v) => !v)}
            className="px-4 py-2.5 rounded-xl border border-surface-200 hover:border-brand-400 text-surface-700 font-medium transition-colors"
          >
            Импорт списком
          </button>
        </div>

        {error && <p className="text-sm text-surface-700">{error}</p>}

        {/* Import box */}
        <AnimatePresence>
          {importing && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="rounded-2xl border border-surface-200 bg-white p-4 space-y-3">
                <p className="text-xs text-surface-700">
                  По строке на ученика: <span className="font-mono">Имя Фамилия, 9А</span>. Класс
                  можно опустить — подставится выбранный сверху.
                </p>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  rows={6}
                  placeholder={"Иванов Иван, 9А\nПетрова Мария, 9А"}
                  className="w-full px-3 py-2 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none font-mono text-sm"
                />
                <button
                  onClick={runImport}
                  disabled={!importText.trim()}
                  className="px-4 py-2 rounded-xl bg-brand-500 text-white font-medium hover:bg-brand-600 disabled:opacity-40 transition-colors"
                >
                  Импортировать
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Student list */}
        <div className="space-y-2">
          {loading ? (
            <p className="text-surface-700 text-sm py-8 text-center">Загрузка…</p>
          ) : students.length === 0 ? (
            <p className="text-surface-700 text-sm py-8 text-center">
              {className ? `В классе ${className} пока нет учеников.` : "Ростер пуст — добавьте учеников."}
            </p>
          ) : (
            students.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-3 rounded-2xl border border-surface-200 bg-white px-4 py-3 shadow-card"
              >
                <div className="w-9 h-9 rounded-full bg-brand-100 flex items-center justify-center text-brand-600 font-bold text-sm shrink-0">
                  {s.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-surface-900 truncate">{s.name}</p>
                  <p className="text-xs text-surface-700">{s.class_name || "без класса"}</p>
                </div>
                <span
                  className={`text-xs px-2.5 py-1 rounded-full ${
                    s.has_pin ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {s.has_pin ? "PIN выдан" : "нет PIN"}
                </span>
                <button
                  onClick={() => issuePin(s)}
                  className="text-sm px-3 py-1.5 rounded-lg border border-surface-200 hover:border-brand-400 text-surface-700 transition-colors whitespace-nowrap"
                >
                  {s.has_pin ? "Сбросить PIN" : "Выдать PIN"}
                </button>
                <button
                  onClick={() => removeStudent(s)}
                  className="text-sm px-2.5 py-1.5 rounded-lg text-surface-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                  title="Удалить"
                >
                  ✕
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </TeacherLayout>
  );
}
