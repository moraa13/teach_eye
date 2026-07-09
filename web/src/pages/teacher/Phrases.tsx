import { useEffect, useMemo, useState } from "react";
import TeacherLayout from "../../components/TeacherLayout";
import { phraseBankApi, type PhraseBank, type PhraseBankTopic } from "../../api";

const TOPIC_GROUPS = [
  { key: "correct", label: "Верно" },
  { key: "correct_struggle", label: "После усилия" },
  { key: "incorrect", label: "Ошибка" },
  { key: "incorrect_repeat", label: "Повтор ошибки" },
  { key: "hint", label: "Подсказка" },
  { key: "signature", label: "Фишка темы" },
];

const EVENT_LABELS: Record<string, string> = {
  correct: "Верно",
  correct_struggle: "После усилия",
  incorrect: "Ошибка",
  incorrect_repeat: "Повтор ошибки",
  correct_3: "3 подряд",
  correct_5: "5 подряд",
  correct_10: "10 подряд",
  broken_3: "Серия 3 сбилась",
  broken_5: "Серия 5 сбилась",
};

type Selection =
  | { kind: "topic"; key: string }
  | { kind: "system"; key: "common" | "streaks" };

type GroupTab = { key: string; label: string; count: number };

export default function Phrases() {
  const [bank, setBank] = useState<PhraseBank | null>(null);
  const [selection, setSelection] = useState<Selection>({ kind: "system", key: "common" });
  const [groupKey, setGroupKey] = useState("correct");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function loadBank() {
    setLoading(true);
    setError("");
    try {
      const data = await phraseBankApi.get();
      setBank(data);
      const firstTopic = Object.keys(data.topics)[0];
      setSelection(firstTopic ? { kind: "topic", key: firstTopic } : { kind: "system", key: "common" });
      setDirty(false);
      setNotice("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить банк фраз");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBank();
  }, []);

  const topicEntries = useMemo(() => {
    if (!bank) return [];
    const needle = query.trim().toLowerCase();
    return Object.entries(bank.topics).filter(([key, topic]) => {
      if (!needle) return true;
      return [
        key,
        topic.title,
        ...(topic.oge_tasks || []).map(String),
      ].join(" ").toLowerCase().includes(needle);
    });
  }, [bank, query]);

  const groupTabs = useMemo<GroupTab[]>(() => {
    if (!bank) return [];
    if (selection.kind === "topic") {
      const topic = bank.topics[selection.key];
      return TOPIC_GROUPS.map((group) => ({
        ...group,
        count: listFromTopic(topic, group.key).length,
      }));
    }
    const section = bank[selection.key] as Record<string, string[]>;
    return Object.keys(section || {}).map((key) => ({
      key,
      label: EVENT_LABELS[key] || key.replace(/_/g, " "),
      count: (section[key] || []).length,
    }));
  }, [bank, selection]);

  useEffect(() => {
    if (groupTabs.length && !groupTabs.some((group) => group.key === groupKey)) {
      setGroupKey(groupTabs[0].key);
    }
  }, [groupTabs, groupKey]);

  const selectedTitle = bank ? titleFor(bank, selection) : "";
  const selectedMeta = bank ? metaFor(bank, selection) : "";
  const phrases = bank ? selectedList(bank, selection, groupKey) : [];
  const currentTab = groupTabs.find((group) => group.key === groupKey);

  function updateList(next: string[]) {
    if (!bank) return;
    setBank(replaceSelectedList(bank, selection, groupKey, next));
    setDirty(true);
    setNotice("");
    setError("");
  }

  async function save() {
    if (!bank || saving) return;
    setSaving(true);
    setError("");
    try {
      await phraseBankApi.save(bank);
      setDirty(false);
      setNotice("Сохранено");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  const actions = (
    <div className="flex items-center gap-2">
      {notice && <span className="text-xs font-semibold text-emerald-300">{notice}</span>}
      {dirty && <span className="text-xs font-semibold text-amber-300">Есть изменения</span>}
      <button
        type="button"
        onClick={loadBank}
        disabled={loading || saving}
        className="min-h-10 rounded-xl bg-surface-100 px-3 text-sm font-semibold text-surface-900 transition-[background-color,color] duration-150 hover:bg-surface-200 disabled:opacity-50"
      >
        Обновить
      </button>
      <button
        type="button"
        onClick={save}
        disabled={!dirty || saving || !bank}
        className="min-h-10 rounded-xl bg-brand-500 px-4 text-sm font-bold text-white shadow-glow transition-[background-color,box-shadow] duration-150 hover:bg-brand-300 disabled:opacity-45"
      >
        {saving ? "Сохраняю..." : "Сохранить"}
      </button>
    </div>
  );

  return (
    <TeacherLayout title="Фразы ОГЭ" actions={actions}>
      {loading && !bank ? (
        <div className="flex h-full items-center justify-center text-sm text-surface-700">Загрузка...</div>
      ) : (
        <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="flex min-h-0 flex-col border-b border-surface-200 bg-surface-50 lg:border-b-0 lg:border-r">
            <div className="border-b border-surface-200 p-4">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Найти тему или номер"
                className="h-11 w-full rounded-xl border px-3 text-sm outline-none transition-[box-shadow,border-color] duration-150 focus:border-brand-500 focus:shadow-glow"
              />
            </div>

            <div className="space-y-2 border-b border-surface-200 p-3">
              <SelectButton
                active={selection.kind === "system" && selection.key === "common"}
                title="Общие реакции"
                meta={`${countSection(bank?.common)} фраз`}
                onClick={() => setSelection({ kind: "system", key: "common" })}
              />
              <SelectButton
                active={selection.kind === "system" && selection.key === "streaks"}
                title="Серии"
                meta={`${countSection(bank?.streaks)} фраз`}
                onClick={() => setSelection({ kind: "system", key: "streaks" })}
              />
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-3">
              <div className="mb-2 flex items-center justify-between px-1 text-xs font-bold uppercase tracking-wide text-surface-700">
                <span>Темы</span>
                <span className="tabular-nums">{topicEntries.length}</span>
              </div>
              <div className="space-y-2">
                {topicEntries.map(([key, topic]) => (
                  <SelectButton
                    key={key}
                    active={selection.kind === "topic" && selection.key === key}
                    title={topic.title}
                    meta={`ОГЭ ${topic.oge_tasks.join(", ")} · ${countTopic(topic)} фраз`}
                    onClick={() => setSelection({ kind: "topic", key })}
                  />
                ))}
              </div>
            </div>
          </aside>

          <main className="flex min-h-0 flex-col">
            <header className="border-b border-surface-200 bg-surface-0 px-5 py-4">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-brand-300">{selectedMeta}</p>
                  <h2 className="mt-1 max-w-4xl text-xl font-bold text-surface-900 text-balance">{selectedTitle}</h2>
                </div>
                <div className="rounded-xl bg-surface-50 px-3 py-2 text-xs font-semibold text-surface-700 shadow-card">
                  <span className="tabular-nums">{phrases.length}</span> в группе
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {groupTabs.map((group) => (
                  <button
                    key={group.key}
                    type="button"
                    onClick={() => setGroupKey(group.key)}
                    className={`min-h-10 rounded-xl px-3 text-sm font-semibold transition-[background-color,color,box-shadow] duration-150 ${
                      group.key === groupKey
                        ? "bg-brand-500 text-white shadow-glow"
                        : "bg-surface-50 text-surface-700 hover:bg-surface-100 hover:text-surface-900"
                    }`}
                  >
                    {group.label}
                    <span className="ml-2 rounded-lg bg-black/15 px-1.5 py-0.5 text-xs tabular-nums">{group.count}</span>
                  </button>
                ))}
              </div>
            </header>

            {error && (
              <div className="border-b border-rose-500/30 bg-rose-500/10 px-5 py-3 text-sm font-semibold text-rose-200">
                {error}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-surface-900">{currentTab?.label || groupKey}</p>
                  <p className="text-xs text-surface-700 text-pretty">Фразы показываются ученику после проверки ответа.</p>
                </div>
                <button
                  type="button"
                  onClick={() => updateList([...phrases, "Новая фраза."])}
                  className="min-h-10 shrink-0 rounded-xl bg-emerald-500/20 px-3 text-sm font-bold text-emerald-200 transition-[background-color,color] duration-150 hover:bg-emerald-500/30"
                >
                  + Фраза
                </button>
              </div>

              <div className="space-y-3">
                {phrases.map((phrase, index) => (
                  <div key={index} className="rounded-2xl bg-surface-50 p-2 shadow-card">
                    <div className="rounded-xl bg-surface-100 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="rounded-lg bg-surface-200 px-2 py-1 text-xs font-bold text-surface-700 tabular-nums">
                          #{index + 1}
                        </span>
                        <button
                          type="button"
                          disabled={phrases.length <= 1}
                          onClick={() => updateList(phrases.filter((_, itemIndex) => itemIndex !== index))}
                          className="min-h-10 min-w-10 rounded-xl bg-rose-500/15 px-3 text-sm font-bold text-rose-200 transition-[background-color,color] duration-150 hover:bg-rose-500/25 disabled:opacity-35"
                          aria-label="Удалить фразу"
                        >
                          x
                        </button>
                      </div>
                      <textarea
                        value={phrase}
                        rows={phrase.length > 130 ? 4 : 2}
                        onChange={(event) => {
                          const next = phrases.slice();
                          next[index] = event.target.value;
                          updateList(next);
                        }}
                        className="w-full resize-y rounded-xl border px-3 py-2 text-sm leading-relaxed outline-none transition-[box-shadow,border-color] duration-150 focus:border-brand-500 focus:shadow-glow"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </main>
        </div>
      )}
    </TeacherLayout>
  );
}

function SelectButton({
  active,
  title,
  meta,
  onClick,
}: {
  active: boolean;
  title: string;
  meta: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-xl px-3 py-2 text-left transition-[background-color,color,box-shadow] duration-150 ${
        active
          ? "bg-brand-500/15 text-surface-900 shadow-glow"
          : "bg-surface-0 text-surface-700 hover:bg-surface-100 hover:text-surface-900"
      }`}
    >
      <span className="block truncate text-sm font-bold">{title}</span>
      <span className="mt-1 block truncate text-xs text-surface-700">{meta}</span>
    </button>
  );
}

function listFromTopic(topic: PhraseBankTopic | undefined, key: string): string[] {
  const value = topic?.[key];
  return Array.isArray(value) ? (value as string[]) : [];
}

function selectedList(bank: PhraseBank, selection: Selection, key: string): string[] {
  if (selection.kind === "topic") {
    return listFromTopic(bank.topics[selection.key], key);
  }
  const section = bank[selection.key] as Record<string, string[]>;
  return section?.[key] || [];
}

function replaceSelectedList(bank: PhraseBank, selection: Selection, key: string, next: string[]): PhraseBank {
  if (selection.kind === "topic") {
    const topic = bank.topics[selection.key];
    return {
      ...bank,
      topics: {
        ...bank.topics,
        [selection.key]: { ...topic, [key]: next },
      },
    };
  }
  return {
    ...bank,
    [selection.key]: {
      ...(bank[selection.key] as Record<string, string[]>),
      [key]: next,
    },
  };
}

function titleFor(bank: PhraseBank, selection: Selection): string {
  if (selection.kind === "topic") return bank.topics[selection.key]?.title || selection.key;
  return selection.key === "common" ? "Общие реакции" : "Серии";
}

function metaFor(bank: PhraseBank, selection: Selection): string {
  if (selection.kind === "topic") {
    const topic = bank.topics[selection.key];
    return topic ? `ОГЭ ${topic.oge_tasks.join(", ")}` : selection.key;
  }
  return selection.key === "common" ? "Запасной голос" : "Стрики";
}

function countTopic(topic: PhraseBankTopic): number {
  return TOPIC_GROUPS.reduce((sum, group) => sum + listFromTopic(topic, group.key).length, 0);
}

function countSection(section?: Record<string, string[]>): number {
  return Object.values(section || {}).reduce((sum, items) => sum + items.length, 0);
}

function errorText(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  const jsonStart = text.indexOf("{");
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(text.slice(jsonStart));
      const errors = parsed?.detail?.errors;
      if (Array.isArray(errors)) return errors.join("; ");
    } catch {
      // Keep the original message.
    }
  }
  return text;
}
