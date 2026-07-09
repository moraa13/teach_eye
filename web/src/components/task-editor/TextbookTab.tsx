import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { examTrackApi, type ExamTrack } from "../../api";
import OgeTab from "./OgeTab";

/** Маппинг «класс школы → какой exam-трек шаблонов показать в правой панели».
 *
 * Учебник для 9 класса = шаблоны ОГЭ (то, к чему 9 классники готовятся); 10–11 = ЕГЭ.
 * Когда заведём свои шаблоны на класс (без экзаменационной нумерации), маппинг будет
 * указывать на сам slug трека (например {"grade-7": "grade-7"}).
 */
const CLASS_TEMPLATE_TRACK: Record<string, string> = {
  "grade-9": "oge",
  "grade-10": "ege",
  "grade-11": "ege",
};

type Props = {
  registerSave: (handler: (() => Promise<void>) | null) => void;
};

/** Учебник: слева выбор класса, справа конструктор шаблонов для соответствующего трека.
 *
 * Контент-панель — `OgeTab` с пропом `track`: внутри он живёт точно так же, как старая
 * ОГЭ-вкладка, просто фильтрует шаблоны по треку, который ему передали.
 */
export default function TextbookTab({ registerSave }: Props) {
  const navigate = useNavigate();
  const [tracks, setTracks] = useState<ExamTrack[]>([]);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    examTrackApi
      .list()
      .then((rows) => {
        setTracks(rows);
        setActiveSlug((prev) => prev ?? rows.find((t) => !t.is_exam)?.slug ?? null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Не удалось загрузить классы"));
  }, []);

  const classes = useMemo(
    () => tracks.filter((t) => !t.is_exam).sort((a, b) => a.sort_order - b.sort_order),
    [tracks],
  );
  const active = classes.find((t) => t.slug === activeSlug) ?? null;
  const templateTrack = active ? CLASS_TEMPLATE_TRACK[active.slug] : undefined;

  return (
    <div className="flex h-full overflow-hidden">
      {/* Left: class picker */}
      <div className="w-[220px] shrink-0 border-r border-surface-200 overflow-auto p-4 space-y-3 bg-surface-50/40">
        <div>
          <p className="text-xs uppercase tracking-wide text-surface-500">Учебник</p>
          <p className="font-semibold text-surface-900">Выбери класс</p>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          {classes.map((cls) => {
            const isActive = cls.slug === activeSlug;
            const linkedTrack = CLASS_TEMPLATE_TRACK[cls.slug];
            return (
              <button
                key={cls.slug}
                onClick={() => setActiveSlug(cls.slug)}
                className={`flex flex-col items-start gap-0.5 px-3 py-2 rounded-xl text-sm font-medium border transition-colors text-left ${
                  isActive
                    ? "bg-brand-500 text-white border-brand-500"
                    : "bg-white border-surface-200 text-surface-700 hover:border-brand-300 hover:text-brand-600"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="text-base">{cls.icon ?? "📚"}</span>
                  <span>{cls.title}</span>
                </span>
                {linkedTrack && (
                  <span className={`text-[10px] uppercase tracking-wide ${isActive ? "text-white/80" : "text-surface-400"}`}>
                    шаблоны: {linkedTrack.toUpperCase()}
                  </span>
                )}
              </button>
            );
          })}
          {!classes.length && !error && (
            <p className="text-xs text-surface-500 italic">Загружаем…</p>
          )}
        </div>

        <div className="pt-3 mt-3 border-t border-surface-200">
          <button
            onClick={() => navigate("/teacher/materials")}
            className="w-full px-3 py-2 rounded-xl bg-white border border-surface-200 text-xs text-surface-600 hover:border-brand-300 hover:text-brand-600 transition-colors"
          >
            📖 Открыть «Материалы»
          </button>
        </div>
      </div>

      {/* Right: template generator filtered by mapped track */}
      <div className="flex-1 overflow-hidden">
        {!active ? (
          <div className="flex h-full items-center justify-center text-sm text-surface-500">
            Выбери класс слева, чтобы начать.
          </div>
        ) : templateTrack ? (
          <OgeTab key={templateTrack} registerSave={registerSave} track={templateTrack} />
        ) : (
          <div className="flex h-full items-center justify-center px-6">
            <div className="text-center max-w-md">
              <p className="text-4xl mb-3">🧩</p>
              <p className="font-semibold text-surface-900">Для «{active.title}» шаблонов пока нет</p>
              <p className="text-sm text-surface-600 mt-2">
                Добавь шаблоны через «Своё задание» и привяжи к треку{" "}
                <code className="text-xs">{active.slug}</code> — они появятся здесь.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
