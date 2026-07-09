import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import WidgetHost from "../../widgets/WidgetHost";
import { bankApi, uploadApi } from "../../api";
import type { Widget } from "../../types";

type AnswerType = "short" | "long" | "choice" | "order" | "code";

const ANSWER_TYPES: { value: AnswerType; label: string; description: string }[] = [
  { value: "short", label: "Короткий ответ", description: "Слово или число" },
  { value: "long", label: "Развёрнутый ответ", description: "Текст или код" },
  { value: "choice", label: "Выбор из вариантов", description: "Один или несколько" },
  { value: "order", label: "Порядок", description: "Расставить по порядку" },
  { value: "code", label: "Код", description: "Python с тестами" },
];

function stripStemHtml(html: string): string {
  // Inverse of `<p>${stem.replace(/\n/g, "</p><p>")}</p>` so the editor shows what was typed.
  if (!html) return "";
  return html
    .replace(/^<p>/, "")
    .replace(/<\/p>$/, "")
    .replace(/<\/p><p>/g, "\n");
}

export default function FreeformTab({
  registerSave,
  editingTaskId = null,
  onExitEdit,
}: {
  registerSave: (handler: (() => Promise<void>) | null) => void;
  editingTaskId?: number | null;
  onExitEdit?: () => void;
}) {
  const [title, setTitle] = useState("");
  const [ogeNumber, setOgeNumber] = useState<number | null>(null);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("easy");
  const [stem, setStem] = useState("");
  const [answerType, setAnswerType] = useState<AnswerType>("short");
  const [answer, setAnswer] = useState("");
  const [choices, setChoices] = useState<string[]>(["", "", "", ""]);
  const [correctChoice, setCorrectChoice] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Widget | null>(null);
  const [error, setError] = useState("");
  const [loadingPrefill, setLoadingPrefill] = useState(false);

  useEffect(() => {
    if (editingTaskId == null) return;
    let cancelled = false;
    setLoadingPrefill(true);
    bankApi.getFull(editingTaskId)
      .then((t) => {
        if (cancelled) return;
        setTitle(t.title);
        setOgeNumber(t.oge_task_number);
        setDifficulty(t.difficulty);
        setStem(stripStemHtml(t.stem_html));
        const at = (["short", "long", "choice", "order", "code"].includes(t.answer_type)
          ? t.answer_type
          : "short") as AnswerType;
        setAnswerType(at);
        if (at === "choice") {
          const opts = (t.widget_config?.options as string[] | undefined) ?? ["", "", "", ""];
          setChoices(opts.length ? opts : ["", "", "", ""]);
          setCorrectChoice(Number(t.widget_config?.correct_index ?? t.answer ?? 0));
        } else {
          setAnswer(t.answer);
        }
        setSaved(null);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Не удалось загрузить задачу"))
      .finally(() => { if (!cancelled) setLoadingPrefill(false); });
    return () => { cancelled = true; };
  }, [editingTaskId]);

  async function handleSave() {
    if (!title.trim() || !stem.trim()) {
      setError("Заполните название и текст задания");
      return;
    }

    setSaving(true);
    setError("");
    setSaved(null);

    try {
      // Build widget config based on answer type
      const widgetConfig: Record<string, unknown> = {
        task_id: 0, // Will be set by server
        prompt: stem,
        answer_format: answerType === "short" ? "слово" : answerType === "choice" ? "выбор" : "текст",
      };

      if (answerType === "choice") {
        widgetConfig.options = choices.filter((c) => c.trim());
        widgetConfig.correct_index = correctChoice;
      } else if (answerType === "code") {
        widgetConfig.starter_code = "";
        widgetConfig.tests = [];
      }

      const payload = {
        title: title.trim(),
        oge_task_number: ogeNumber,
        difficulty,
        stem_html: `<p>${stem.replace(/\n/g, "</p><p>")}</p>`,
        answer_type: answerType,
        answer: answerType === "choice" ? String(correctChoice) : answer,
        widget_type: `freeform_${answerType}`,
        widget_config: widgetConfig,
      };
      const task = editingTaskId != null
        ? await bankApi.updateFreeform(editingTaskId, payload)
        : await bankApi.createFreeform(payload);

      // Create preview widget
      const widget: Widget = {
        id: task.id,
        widget_type: `freeform_${answerType}`,
        title: task.title,
        config: widgetConfig,
      };

      setSaved(widget);
      if (editingTaskId == null) {
        setTitle("");
        setStem("");
        setAnswer("");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      setSaving(false);
    }
  }

  const doSave = useCallback(async () => {
    await handleSave();
  }, [title, stem, answerType, answer, choices, correctChoice, ogeNumber, difficulty, editingTaskId]);

  useEffect(() => {
    registerSave(doSave);
    return () => registerSave(null);
  }, [registerSave, doSave]);

  function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    uploadApi.image(file).then((result) => {
      // Insert image markdown at cursor position
      const imgMarkdown = `\n![${file.name}](${result.url})\n`;
      setStem((prev) => prev + imgMarkdown);
    }).catch(() => {
      setError("Не удалось загрузить изображение");
    });

    e.target.value = "";
  }

  return (
    <div className="h-full overflow-auto">
      <div className="max-w-4xl mx-auto p-6 space-y-6">
        {editingTaskId != null && (
          <div className="flex items-center justify-between rounded-xl border border-brand-200 bg-brand-500/15 px-4 py-2.5">
            <span className="text-sm text-brand-700">
              {loadingPrefill ? "Загружаем задачу…" : `Редактирование задачи #${editingTaskId}`}
            </span>
            <button
              onClick={() => onExitEdit?.()}
              className="text-xs text-brand-700 hover:text-brand-900 underline"
            >
              Новая задача
            </button>
          </div>
        )}
        {/* Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="text-xs font-medium text-surface-700 mb-1 block">Название</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Задача на проценты"
              className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-surface-700 mb-1 block">Номер ОГЭ</label>
            <select
              value={ogeNumber ?? ""}
              onChange={(e) => setOgeNumber(e.target.value ? Number(e.target.value) : null)}
              className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400 bg-white"
            >
              <option value="">Без номера</option>
              {Array.from({ length: 15 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>№{n}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-surface-700 mb-1 block">Сложность</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as "easy" | "medium" | "hard")}
              className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400 bg-white"
            >
              <option value="easy">Лёгкое</option>
              <option value="medium">Среднее</option>
              <option value="hard">Сложное</option>
            </select>
          </div>
        </div>

        {/* Rich-text editor (simplified — textarea for now, TipTap later) */}
        <div>
          <label className="text-xs font-medium text-surface-700 mb-1 block">Текст задания</label>
          <div className="relative">
            <textarea
              value={stem}
              onChange={(e) => setStem(e.target.value)}
              placeholder="Введите текст задания...&#10;&#10;Поддерживается:&#10;- **жирный**&#10;- *курсив*&#10;- `код`&#10;- ![изображение](url)"
              rows={8}
              className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400 resize-none font-mono"
            />
            <label className="absolute top-2 right-2 px-2 py-1 rounded-lg bg-surface-100 hover:bg-surface-200 text-surface-700 text-xs cursor-pointer transition-colors">
              📷 Фото
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImageUpload}
              />
            </label>
          </div>
          <p className="text-xs text-surface-500 mt-1">
            Подсказка: используйте **жирный**, *курсив*, `код`, ![фото](url)
          </p>
        </div>

        {/* Answer type */}
        <div>
          <label className="text-xs font-medium text-surface-700 mb-2 block">Тип ответа</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ANSWER_TYPES.map((type) => (
              <button
                key={type.value}
                onClick={() => setAnswerType(type.value)}
                className={`px-3 py-2 rounded-xl border text-left transition-colors ${
                  answerType === type.value
                    ? "border-brand-400 bg-brand-500/15 text-brand-700"
                    : "border-surface-200 hover:border-brand-300 text-surface-700"
                }`}
              >
                <p className="text-sm font-medium">{type.label}</p>
                <p className="text-xs opacity-70">{type.description}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Answer input (depends on type) */}
        {answerType === "short" && (
          <div>
            <label className="text-xs font-medium text-surface-700 mb-1 block">Правильный ответ</label>
            <input
              type="text"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Слово или число"
              className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400"
            />
          </div>
        )}

        {answerType === "choice" && (
          <div className="space-y-2">
            <label className="text-xs font-medium text-surface-700 mb-1 block">Варианты ответов</label>
            {choices.map((choice, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="correct"
                  checked={correctChoice === idx}
                  onChange={() => setCorrectChoice(idx)}
                  className="w-4 h-4"
                />
                <input
                  type="text"
                  value={choice}
                  onChange={(e) => {
                    const newChoices = [...choices];
                    newChoices[idx] = e.target.value;
                    setChoices(newChoices);
                  }}
                  placeholder={`Вариант ${idx + 1}`}
                  className="flex-1 px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400"
                />
              </div>
            ))}
            <p className="text-xs text-surface-500">Выберите правильный ответ радио-кнопкой</p>
          </div>
        )}

        {answerType === "code" && (
          <div>
            <label className="text-xs font-medium text-surface-700 mb-1 block">Решение (для проверки)</label>
            <textarea
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="# Решение учителя (не показывается ученику)&#10;def solve():&#10;    ..."
              rows={6}
              className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400 resize-none font-mono"
            />
          </div>
        )}

        {error && <p className="text-sm text-rose-600">{error}</p>}

        {/* Buttons */}
        <div className="flex gap-3">
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 py-2.5 rounded-xl bg-brand-500 text-white font-semibold hover:bg-brand-600 disabled:opacity-40 transition-colors"
          >
            {saving
              ? "Сохраняем…"
              : saved
                ? "Сохранено ✓"
                : editingTaskId != null
                  ? "Обновить задачу"
                  : "Сохранить в банк"}
          </button>
        </div>

        {/* Preview */}
        {saved && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-2xl border border-surface-200 shadow-card p-6"
          >
            <p className="text-xs text-surface-500 mb-4">Предпросмотр (так увидит ученик):</p>
            <WidgetHost widget={saved} mode="preview" />
          </motion.div>
        )}
      </div>
    </div>
  );
}
