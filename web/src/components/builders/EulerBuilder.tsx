import type { TemplateSlot } from "../../api";

type Cfg = {
  mode?: "2" | "3";
  // 2-set
  word_a?: string; word_b?: string;
  find: string;
  a?: number | string; b?: number | string; union?: number | string; inter?: number | string;
  // 3-set
  words?: string[];
  c?: number | string; ab?: number | string; ac?: number | string; bc?: number | string;
  abc?: number | string; u?: number | string;
};

const DEFAULT2: Cfg = { mode: "2", word_a: "Рыбак", word_b: "Рыбка", find: "b", a: 260, union: 780, inter: 50 };
const DEFAULT3: Cfg = { mode: "3", words: ["Капот", "Кокон", "Гусеница"], find: "bc", a: 40, b: 22, c: 20, ab: 0, ac: 10, u: 66 };

const CELL = "text-sm border border-surface-200 rounded-lg px-2 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900";

function parse(v: string): Cfg {
  try { const o = JSON.parse(v); if (o && typeof o === "object") return o; } catch { /* ignore */ }
  return DEFAULT2;
}
function ni(x: unknown): number | null {
  const n = parseInt(String(x ?? ""), 10);
  return Number.isNaN(n) ? null : n;
}

// 2-set: |A∪B| = |A| + |B| − |A∩B|
function solve2(c: Cfg): number | null {
  const a = ni(c.a), b = ni(c.b), u = ni(c.union), i = ni(c.inter);
  if (c.find === "union" && a != null && b != null && i != null) return a + b - i;
  if (c.find === "a" && b != null && u != null && i != null) return u - b + i;
  if (c.find === "b" && a != null && u != null && i != null) return u - a + i;
  if (c.find === "inter" && a != null && b != null && u != null) return a + b - u;
  return null;
}

// 3-set: |A∪B∪C| = Σsingles − Σpairs + triple
const C3: Record<string, number> = { u: 1, a: -1, b: -1, c: -1, ab: 1, ac: 1, bc: 1, abc: -1 };
function solve3(c: Cfg): number | null {
  const vals: Record<string, number | null> = {};
  for (const k in C3) vals[k] = ni((c as Record<string, unknown>)[k]);
  if (vals.abc == null && c.find !== "abc" && ["ab", "ac", "bc"].some((p) => vals[p] === 0)) vals.abc = 0;
  if (Object.keys(C3).some((k) => k !== c.find && vals[k] == null)) return null;
  let s = 0;
  for (const k in C3) if (k !== c.find) s += C3[k] * (vals[k] as number);
  const x = -s / C3[c.find];
  return Number.isInteger(x) ? x : null;
}

type Props = { slot: TemplateSlot; value: string; slotValues: Record<string, string>; onChange: (v: string) => void };

export default function EulerBuilder({ value, onChange }: Props) {
  const c = parse(value);
  const mode = c.mode === "3" ? "3" : "2";
  const set = (next: Cfg) => onChange(JSON.stringify(next));
  const setField = (k: string, v: string) => set({ ...c, [k]: v });
  const words = c.words ?? ["A", "B", "C"];

  const answer = mode === "3" ? solve3(c) : solve2(c);

  const finds2 = [
    { k: "a", l: `по «${c.word_a || "A"}»` }, { k: "b", l: `по «${c.word_b || "B"}»` },
    { k: "union", l: "по A ИЛИ B" }, { k: "inter", l: "по A И B" },
  ];
  const vals2 = [
    { k: "a", l: c.word_a || "A" }, { k: "b", l: c.word_b || "B" },
    { k: "union", l: "A ИЛИ B (всего)" }, { k: "inter", l: "A И B (оба)" },
  ];
  const items3 = [
    { k: "a", l: words[0] }, { k: "b", l: words[1] }, { k: "c", l: words[2] },
    { k: "ab", l: `${words[0]} & ${words[1]}` }, { k: "ac", l: `${words[0]} & ${words[2]}` }, { k: "bc", l: `${words[1]} & ${words[2]}` },
    { k: "abc", l: `${words[0]} & ${words[1]} & ${words[2]}` }, { k: "u", l: `${words[0]} | ${words[1]} | ${words[2]}` },
  ];

  function ValRow({ k, l }: { k: string; l: string }) {
    return k === c.find ? (
      <div className="flex items-center gap-2 text-sm">
        <span className="w-40 shrink-0 text-surface-600 truncate">{l}</span>
        <span className="flex-1 px-2 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">{answer != null ? answer : "—"} (ответ)</span>
      </div>
    ) : (
      <div className="flex items-center gap-2 text-sm">
        <span className="w-40 shrink-0 text-surface-600 truncate">{l}</span>
        <input type="number" value={String((c as Record<string, unknown>)[k] ?? "")} onChange={(e) => setField(k, e.target.value)} className={`${CELL} flex-1`} />
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-surface-200 p-3 bg-surface-50/50">
      {/* Mode toggle */}
      <div className="flex gap-1 text-xs">
        {(["2", "3"] as const).map((m) => (
          <button key={m} onClick={() => set(m === "3" ? DEFAULT3 : DEFAULT2)}
            className={`px-2.5 py-1 rounded-lg font-medium ${mode === m ? "bg-brand-500 text-white" : "bg-white border border-surface-200 text-surface-700"}`}>
            {m} запроса
          </button>
        ))}
      </div>

      {mode === "3" ? (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            {[0, 1, 2].map((i) => (
              <input key={i} value={words[i] ?? ""} onChange={(e) => { const w = [...words]; w[i] = e.target.value; set({ ...c, words: w }); }} className={CELL} />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-surface-600 shrink-0">Найти</span>
            <select value={c.find} onChange={(e) => setField("find", e.target.value)} className={`${CELL} flex-1`}>
              {items3.map((it) => <option key={it.k} value={it.k}>{it.l}</option>)}
            </select>
          </div>
          <div className="space-y-1">{items3.map((it) => <ValRow key={it.k} k={it.k} l={it.l} />)}</div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <input value={c.word_a ?? ""} onChange={(e) => setField("word_a", e.target.value)} placeholder="Запрос A" className={CELL} />
            <input value={c.word_b ?? ""} onChange={(e) => setField("word_b", e.target.value)} placeholder="Запрос B" className={CELL} />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-surface-600 shrink-0">Найти</span>
            <select value={c.find} onChange={(e) => setField("find", e.target.value)} className={`${CELL} flex-1`}>
              {finds2.map((f) => <option key={f.k} value={f.k}>{f.l}</option>)}
            </select>
          </div>
          <div className="space-y-1">{vals2.map((v) => <ValRow key={v.k} k={v.k} l={v.l} />)}</div>
        </>
      )}

      <p className="text-[11px] text-surface-500">Авто-проверка по формуле включений-исключений. {answer == null && "Заполни известные числа."}</p>
    </div>
  );
}
