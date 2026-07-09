import { useEffect, useMemo, useReducer, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

type Act = 1 | 2 | 3;

type Insight = {
  id: string;
  title: string;
  description: string;
  source: string;
  icon: string;
  tone: "brand" | "emerald" | "amber" | "rose";
};

const INSIGHTS: Insight[] = [
  {
    id: "visual",
    title: "Визуальный мыслитель",
    description: "Ты выбираешь схемы и графы там, где другие выбирают код.",
    source: "Вопрос 3 · «Что понятнее: формула или диаграмма?» → диаграмма",
    icon: "✦",
    tone: "brand",
  },
  {
    id: "hands-on",
    title: "Любишь проверять руками",
    description: "Лучше понимаешь, когда можешь покрутить пример сам.",
    source: "Вопрос 5 · «Как разбираешься в новой теме?» → пробую сам",
    icon: "✻",
    tone: "emerald",
  },
  {
    id: "logic",
    title: "Сильная логика",
    description: "Логические задачи даются тебе легче алгоритмических.",
    source: "Вопрос 2 · 3 из 4 ответов про «найди закономерность»",
    icon: "✜",
    tone: "amber",
  },
  {
    id: "rhythm",
    title: "Короткие сессии",
    description: "20–30 минут в день — твой ритм, не марафон.",
    source: "Вопрос 7 · «Сколько готов заниматься за раз?» → 20–30 мин",
    icon: "❖",
    tone: "rose",
  },
];

const QUOTES = [
  "Понятнее диаграмма, чем формула",
  "Готов заниматься 20–30 минут в день",
  "Люблю разбирать ошибки руками",
];

const PLAN_LESSONS = [
  "Графы — как дороги между городами",
  "Алгоритмы поиска: разбор на лабиринте",
  "Условные переходы через блок-схему",
];

const ARCHETYPE = "Визуальный исследователь";
const TOTAL_LESSONS = 12;

const TONE_CHIP: Record<Insight["tone"], string> = {
  brand: "bg-brand-500/20 text-brand-300 ring-brand-500/30",
  emerald: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  amber: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  rose: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
};

const TONE_BORDER: Record<Insight["tone"], string> = {
  brand: "border-brand-500/40",
  emerald: "border-emerald-500/40",
  amber: "border-amber-500/40",
  rose: "border-rose-500/40",
};

function Particles({ reduced }: { reduced: boolean }) {
  const dots = useMemo(
    () =>
      Array.from({ length: 22 }).map((_, i) => ({
        id: i,
        left: Math.random() * 100,
        top: 60 + Math.random() * 40,
        size: 3 + Math.random() * 5,
        delay: Math.random() * 4,
        duration: 6 + Math.random() * 4,
      })),
    [],
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {dots.map((d) => (
        <motion.span
          key={d.id}
          className="absolute rounded-full bg-brand-500/50"
          style={{ left: `${d.left}%`, top: `${d.top}%`, width: d.size, height: d.size }}
          initial={{ opacity: 0, y: 0 }}
          animate={
            reduced
              ? { opacity: 0.25 }
              : { opacity: [0, 0.6, 0], y: [0, -80, -160] }
          }
          transition={
            reduced
              ? { duration: 0 }
              : { duration: d.duration, delay: d.delay, repeat: Infinity, ease: "easeOut" }
          }
        />
      ))}
    </div>
  );
}

function PulsingEye({ small, reduced }: { small: boolean; reduced: boolean }) {
  const size = small ? 40 : 160;
  return (
    <motion.svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      animate={reduced ? {} : { scale: [1, 1.06, 1] }}
      transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
    >
      <defs>
        <radialGradient id="eye-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#b8721c" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#b8721c" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="46" fill="url(#eye-glow)" />
      <circle cx="50" cy="50" r="38" fill="none" stroke="#a8762e" strokeOpacity="0.5" strokeWidth="1.5" />
      <circle cx="50" cy="50" r="26" fill="none" stroke="#b8721c" strokeWidth="2.5" />
      <motion.circle
        cx="50"
        cy="50"
        r="10"
        fill="#985a14"
        animate={reduced ? {} : { r: [10, 12.5, 10] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
      />
      <circle cx="46" cy="46" r="3" fill="#eaf0ff" fillOpacity="0.8" />
    </motion.svg>
  );
}

function Typewriter({ text }: { text: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setShown(i);
      if (i >= text.length) clearInterval(id);
    }, 22);
    return () => clearInterval(id);
  }, [text]);
  return (
    <span>
      {text.slice(0, shown)}
      <span className="inline-block w-[2px] h-[1em] bg-brand-500 align-middle ml-0.5 animate-pulse" />
    </span>
  );
}

function InsightCardView({ insight, index }: { insight: Insight; index: number }) {
  const [foundFlash, setFoundFlash] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setFoundFlash(false), 800);
    return () => clearTimeout(id);
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: "easeOut", delay: index * 0.04 }}
      className={`relative bg-surface-50/80 backdrop-blur-sm rounded-2xl border ${TONE_BORDER[insight.tone]} p-5 shadow-card`}
    >
      <div className="flex items-start gap-3">
        <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl ring-1 shrink-0 ${TONE_CHIP[insight.tone]}`}>
          {insight.icon}
        </div>
        <div className="min-w-0">
          <p className="font-semibold text-surface-900 leading-tight">{insight.title}</p>
          <p className="text-sm text-surface-700 mt-1 leading-snug">{insight.description}</p>
          <p className="text-[11px] text-surface-700/70 mt-3 leading-snug">{insight.source}</p>
        </div>
      </div>
      <AnimatePresence>
        {foundFlash && (
          <motion.span
            initial={{ opacity: 0, y: -4, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="absolute top-3 right-3 text-[10px] font-bold tracking-wide uppercase text-emerald-300 bg-emerald-500/15 rounded-full px-2 py-0.5 ring-1 ring-emerald-500/30"
          >
            ✓ найдено
          </motion.span>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

type State = { act: Act; insightsShown: number; quoteIndex: number };

type Action =
  | { type: "next-quote" }
  | { type: "to-act-2" }
  | { type: "reveal-insight" }
  | { type: "to-act-3" }
  | { type: "skip" };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "next-quote":
      return { ...state, quoteIndex: Math.min(state.quoteIndex + 1, QUOTES.length - 1) };
    case "to-act-2":
      return state.act === 1 ? { ...state, act: 2 } : state;
    case "reveal-insight":
      return { ...state, insightsShown: Math.min(state.insightsShown + 1, INSIGHTS.length) };
    case "to-act-3":
    case "skip":
      return { act: 3, insightsShown: INSIGHTS.length, quoteIndex: QUOTES.length - 1 };
  }
}

export default function OnboardingAnalysis() {
  const nav = useNavigate();
  const reduced = !!useReducedMotion();
  const [state, dispatch] = useReducer(reducer, { act: 1, insightsShown: 0, quoteIndex: 0 });

  useEffect(() => {
    if (state.act !== 1) return;
    if (reduced) {
      const id = setTimeout(() => dispatch({ type: "to-act-2" }), 400);
      return () => clearTimeout(id);
    }
    const q1 = setTimeout(() => dispatch({ type: "next-quote" }), 800);
    const q2 = setTimeout(() => dispatch({ type: "next-quote" }), 1600);
    const toAct2 = setTimeout(() => dispatch({ type: "to-act-2" }), 2400);
    return () => {
      clearTimeout(q1);
      clearTimeout(q2);
      clearTimeout(toAct2);
    };
  }, [state.act, reduced]);

  useEffect(() => {
    if (state.act !== 2) return;
    if (reduced) {
      const id = setTimeout(() => dispatch({ type: "to-act-3" }), 600);
      return () => clearTimeout(id);
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (let i = 0; i < INSIGHTS.length; i += 1) {
      timers.push(setTimeout(() => dispatch({ type: "reveal-insight" }), 300 + i * 1100));
    }
    timers.push(setTimeout(() => dispatch({ type: "to-act-3" }), 300 + INSIGHTS.length * 1100 + 700));
    return () => timers.forEach(clearTimeout);
  }, [state.act, reduced]);

  function handleStart() {
    nav("/student/cabinet");
  }

  const progress = state.insightsShown / INSIGHTS.length;

  return (
    <div className="relative min-h-screen overflow-hidden bg-surface-0 text-surface-900 flex flex-col">
      {/* Soft glow accents */}
      <div className="pointer-events-none absolute -top-32 -left-32 w-[420px] h-[420px] rounded-full bg-brand-500/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-40 w-[520px] h-[520px] rounded-full bg-brand-700/25 blur-3xl" />
      <Particles reduced={reduced} />

      <button
        onClick={() => dispatch({ type: "skip" })}
        className="absolute top-4 right-5 z-20 text-xs font-medium text-surface-700 hover:text-surface-900 transition-colors"
        autoFocus
      >
        Пропустить →
      </button>

      <AnimatePresence>
        {state.act > 1 && (
          <motion.div
            key="brand-mark"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="absolute top-3 left-5 z-10 flex items-center gap-2"
          >
            <PulsingEye small reduced={reduced} />
            <span className="text-sm font-semibold tracking-tight text-surface-900">Метод548</span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 py-12">
        <AnimatePresence mode="wait">
          {state.act === 1 && (
            <motion.div
              key="act-1"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.4 }}
              className="flex flex-col items-center gap-6 text-center max-w-md"
            >
              <PulsingEye small={false} reduced={reduced} />
              <div className="space-y-3">
                <h1 className="text-2xl sm:text-3xl font-bold text-surface-900 tracking-tight">
                  Слушаем твои ответы…
                </h1>
                <p className="text-base text-surface-700 min-h-[1.5em]">
                  «<Typewriter key={state.quoteIndex} text={QUOTES[state.quoteIndex]} />»
                </p>
              </div>
            </motion.div>
          )}

          {state.act === 2 && (
            <motion.div
              key="act-2"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.4 }}
              className="w-full max-w-3xl space-y-6"
            >
              <div className="text-center space-y-2">
                <h2 className="text-xl sm:text-2xl font-bold text-surface-900 tracking-tight">
                  Что мы про тебя поняли
                </h2>
                <p className="text-xs uppercase tracking-wider text-surface-700/80 font-semibold">
                  {state.insightsShown} из {INSIGHTS.length} инсайтов собрано
                </p>
                <div className="mx-auto h-1 w-full max-w-xs bg-surface-100 rounded-full overflow-hidden">
                  <motion.div
                    className="h-full bg-brand-500"
                    animate={{ width: `${progress * 100}%` }}
                    transition={{ duration: 0.5, ease: "easeOut" }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                {INSIGHTS.slice(0, state.insightsShown).map((insight, i) => (
                  <InsightCardView key={insight.id} insight={insight} index={i} />
                ))}
              </div>
            </motion.div>
          )}

          {state.act === 3 && (
            <motion.div
              key="act-3"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: "easeOut" }}
              className="w-full max-w-xl space-y-6"
            >
              <div className="flex flex-wrap items-center justify-center gap-2">
                {INSIGHTS.map((it) => (
                  <span
                    key={it.id}
                    className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full ring-1 ${TONE_CHIP[it.tone]}`}
                  >
                    <span>{it.icon}</span>
                    <span>{it.title}</span>
                  </span>
                ))}
              </div>

              <motion.div
                initial={{ opacity: 0, y: 20, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.5, delay: 0.3 }}
                className="relative bg-surface-50/90 backdrop-blur-sm rounded-3xl border border-brand-500/30 shadow-card p-7 sm:p-9 space-y-6"
              >
                <div className="absolute -inset-px rounded-3xl shadow-glow pointer-events-none" />

                <div className="text-center space-y-2">
                  <p className="text-xs uppercase tracking-widest text-surface-700/80 font-semibold">
                    Твой архетип
                  </p>
                  <p className="text-3xl sm:text-4xl font-bold text-brand-500 tracking-tight">
                    ✦ {ARCHETYPE}
                  </p>
                </div>

                <div className="space-y-3">
                  <p className="text-sm text-surface-700 text-center">
                    Подобрали{" "}
                    <span className="font-bold text-surface-900">{TOTAL_LESSONS} уроков</span>,
                    начнём с этих трёх:
                  </p>
                  <ul className="space-y-2">
                    {PLAN_LESSONS.map((title, i) => (
                      <motion.li
                        key={title}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.5 + i * 0.15 }}
                        className="flex items-center gap-3 bg-brand-500/10 rounded-xl px-3 py-2.5 border border-brand-500/20"
                      >
                        <span className="w-7 h-7 rounded-lg bg-brand-500 text-surface-0 font-bold text-sm flex items-center justify-center shrink-0">
                          {i + 1}
                        </span>
                        <span className="text-sm font-medium text-surface-900">{title}</span>
                      </motion.li>
                    ))}
                  </ul>
                </div>

                <button
                  onClick={handleStart}
                  autoFocus
                  className="w-full py-3.5 rounded-2xl bg-brand-500 text-surface-0 font-semibold text-base shadow-card hover:bg-brand-600 active:scale-[0.98] transition-all"
                >
                  Начать первый урок →
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
