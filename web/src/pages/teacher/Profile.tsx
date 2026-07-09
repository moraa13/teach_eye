import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import TeacherLayout from "../../components/TeacherLayout";
import { api } from "../../api/client";

interface TeacherProfile {
  id: number;
  name: string;
  email: string;
  avatar_url: string;
  is_admin: boolean;
  created_at: string | null;
}

export default function Profile() {
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Password change
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    fetchProfile();
  }, []);

  async function fetchProfile() {
    try {
      const data = await api.get<TeacherProfile>("/teacher/profile");
      setProfile(data);
      setName(data.name);
      setEmail(data.email);
    } catch (e) {
      setMessage({ type: "error", text: "Не удалось загрузить профиль" });
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      await api.put("/teacher/profile", { name, email });
      setMessage({ type: "success", text: "Профиль обновлён" });
      await fetchProfile();
    } catch (e: any) {
      setMessage({ type: "error", text: e.message || "Ошибка сохранения" });
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);

    if (newPassword !== confirmPassword) {
      setMessage({ type: "error", text: "Пароли не совпадают" });
      return;
    }

    if (newPassword.length < 6) {
      setMessage({ type: "error", text: "Пароль должен быть не короче 6 символов" });
      return;
    }

    setChangingPassword(true);

    try {
      await api.post("/teacher/change-password", {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setMessage({ type: "success", text: "Пароль изменён" });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (e: any) {
      setMessage({ type: "error", text: e.message || "Ошибка смены пароля" });
    } finally {
      setChangingPassword(false);
    }
  }

  if (loading) {
    return (
      <TeacherLayout title="Профиль">
        <div className="flex items-center justify-center h-full">
          <div className="w-8 h-8 border-2 border-brand-300 border-t-brand-500 rounded-full animate-spin" />
        </div>
      </TeacherLayout>
    );
  }

  return (
    <TeacherLayout title="Профиль">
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

        {/* Profile info */}
        <div className="rounded-2xl border border-surface-200 bg-white p-6 space-y-4">
          <h2 className="text-lg font-semibold text-surface-900">Информация</h2>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Имя</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teacher@school.ru"
                className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-surface-500">
              <span>Роль:</span>
              <span className={`px-2 py-0.5 rounded ${profile?.is_admin ? "bg-purple-100 text-purple-700" : "bg-surface-100 text-surface-700"}`}>
                {profile?.is_admin ? "Администратор" : "Учитель"}
              </span>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
            >
              {saving ? "Сохранение..." : "Сохранить"}
            </button>
          </form>
        </div>

        {/* Change password */}
        <div className="rounded-2xl border border-surface-200 bg-white p-6 space-y-4">
          <h2 className="text-lg font-semibold text-surface-900">Смена пароля</h2>

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Текущий пароль</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Новый пароль</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Подтвердите новый пароль</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400"
              />
            </div>

            <button
              type="submit"
              disabled={changingPassword}
              className="px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
            >
              {changingPassword ? "Смена..." : "Сменить пароль"}
            </button>
          </form>
        </div>
      </div>
    </TeacherLayout>
  );
}
