import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import TeacherLayout from "../../components/TeacherLayout";
import { api } from "../../api/client";

interface TeacherSettings {
  default_lesson_duration: number;
  classes: string[];
  subject: string;
}

const ALL_CLASSES = [
  "5А", "5Б", "5В", "5Г", "5Д",
  "6А", "6Б", "6В", "6Г", "6Д",
  "7А", "7Б", "7В", "7Г", "7Д",
  "8А", "8Б", "8В", "8Г", "8Д",
  "9А", "9Б", "9В", "9Г", "9Д",
  "10А", "10Б", "10В", "10Г", "10Д",
  "11А", "11Б", "11В", "11Г", "11Д",
];

export default function Settings() {
  const [settings, setSettings] = useState<TeacherSettings>({
    default_lesson_duration: 45,
    classes: [],
    subject: "Информатика",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [newClass, setNewClass] = useState("");

  useEffect(() => {
    fetchSettings();
  }, []);

  async function fetchSettings() {
    try {
      const data = await api.get<TeacherSettings>("/teacher/settings");
      setSettings(data);
    } catch (e) {
      setMessage({ type: "error", text: "Не удалось загрузить настройки" });
    } finally {
      setLoading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      const data = await api.put<TeacherSettings>("/teacher/settings", settings);
      setSettings(data);
      setMessage({ type: "success", text: "Настройки сохранены" });
    } catch (e: any) {
      setMessage({ type: "error", text: e.message || "Ошибка сохранения" });
    } finally {
      setSaving(false);
    }
  }

  function addClass(className: string) {
    if (className && !settings.classes.includes(className)) {
      setSettings({ ...settings, classes: [...settings.classes, className].sort() });
    }
    setNewClass("");
  }

  function removeClass(className: string) {
    setSettings({ ...settings, classes: settings.classes.filter((c) => c !== className) });
  }

  if (loading) {
    return (
      <TeacherLayout title="Настройки">
        <div className="flex items-center justify-center h-full">
          <div className="w-8 h-8 border-2 border-brand-300 border-t-brand-500 rounded-full animate-spin" />
        </div>
      </TeacherLayout>
    );
  }

  return (
    <TeacherLayout title="Настройки">
      <div className="max-w-2xl mx-auto p-6 space-y-6">
        {message && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className={`rounded-xl px-4 py-3 text-sm ${
              message.type === "success"
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-rose-50 text-rose-700 border border-rose-200"
            }`}
          >
            {message.text}
          </motion.div>
        )}

        <form onSubmit={handleSave} className="space-y-6">
          {/* Default lesson duration */}
          <div className="rounded-2xl border border-surface-200 bg-white p-6 space-y-4">
            <h2 className="text-lg font-semibold text-surface-900">Урок по умолчанию</h2>

            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">
                Длительность урока (минуты)
              </label>
              <input
                type="number"
                min={5}
                max={180}
                value={settings.default_lesson_duration}
                onChange={(e) =>
                  setSettings({ ...settings, default_lesson_duration: parseInt(e.target.value) || 45 })
                }
                className="w-32 px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400"
              />
              <p className="text-xs text-surface-500 mt-1">От 5 до 180 минут</p>
            </div>
          </div>

          {/* Classes */}
          <div className="rounded-2xl border border-surface-200 bg-white p-6 space-y-4">
            <h2 className="text-lg font-semibold text-surface-900">Мои классы</h2>

            <div className="space-y-2">
              {settings.classes.length === 0 ? (
                <p className="text-sm text-surface-500">Классы не добавлены</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {settings.classes.map((cls) => (
                    <motion.span
                      key={cls}
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-500/15 text-brand-700 text-sm border border-brand-200"
                    >
                      {cls}
                      <button
                        type="button"
                        onClick={() => removeClass(cls)}
                        className="text-brand-400 hover:text-rose-500 transition-colors"
                      >
                        ✕
                      </button>
                    </motion.span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Добавить класс</label>
              <div className="flex gap-2">
                <select
                  value={newClass}
                  onChange={(e) => setNewClass(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400 bg-white"
                >
                  <option value="">Выберите класс...</option>
                  {ALL_CLASSES.filter((c) => !settings.classes.includes(c)).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => addClass(newClass)}
                  disabled={!newClass}
                  className="px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
                >
                  Добавить
                </button>
              </div>
            </div>
          </div>

          {/* Subject */}
          <div className="rounded-2xl border border-surface-200 bg-white p-6 space-y-4">
            <h2 className="text-lg font-semibold text-surface-900">Предмет</h2>

            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Текущий предмет</label>
              <input
                type="text"
                value={settings.subject}
                onChange={(e) => setSettings({ ...settings, subject: e.target.value })}
                disabled
                className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm bg-surface-50 text-surface-500 cursor-not-allowed"
              />
              <p className="text-xs text-surface-500 mt-1">
                Поддержка других предметов будет добавлена позже
              </p>
            </div>
          </div>

          {/* Save button */}
          <button
            type="submit"
            disabled={saving}
            className="w-full px-4 py-3 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
          >
            {saving ? "Сохранение..." : "Сохранить настройки"}
          </button>
        </form>
      </div>
    </TeacherLayout>
  );
}
