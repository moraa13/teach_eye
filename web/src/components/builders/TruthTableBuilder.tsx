/**
 * TruthTableBuilder — EGE №2 builder. Teacher edits a Boolean expression and
 * a partially-revealed truth table; the component continuously computes the
 * unique column→variable permutation answer and shuffles puzzles on demand.
 *
 * State is serialized as JSON: {rows, answer, vars}.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { TemplateSlot } from "../../api";

// ── Expression parser (mirrors server/logic/truth_table.py) ─────────────────

const CANON: readonly string[] = ["w", "x", "y", "z"];

const ALIASES: Record<string, string> = {
  "&": "∧", "*": "∧", "|": "∨", "!": "¬", "~": "¬",
};

function tokenize(expr: string): string[] {
  let s = expr.trim();
  if (s.toLowerCase().startsWith("f")) {
    const rest = s.slice(1).trimStart();
    if (rest.startsWith("=")) s = rest.slice(1).trimStart();
  }
  const out: string[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (s.slice(i, i + 3) === "<->") { out.push("≡"); i += 3; continue; }
    if (s.slice(i, i + 2) === "==")  { out.push("≡"); i += 2; continue; }
    if (s.slice(i, i + 2) === "->")  { out.push("→"); i += 2; continue; }
    if ("()".includes(c)) { out.push(c); i++; continue; }
    if ("∧∨¬≡→".includes(c)) { out.push(c); i++; continue; }
    if (ALIASES[c]) { out.push(ALIASES[c]); i++; continue; }
    if (/[a-zA-Zа-яА-Я]/.test(c)) { out.push(c.toLowerCase()); i++; continue; }
    throw new Error(`Unexpected character ${c}`);
  }
  return out;
}

type EvalFn = (env: Record<string, boolean>) => boolean;

function parse(expr: string): EvalFn {
  const toks = tokenize(expr);
  if (!toks.length) throw new Error("Empty expression");
  let p = 0;
  const peek = () => (p < toks.length ? toks[p] : null);
  const eat = (t?: string) => {
    const v = peek();
    if (v === null) throw new Error("Unexpected end");
    if (t && v !== t) throw new Error(`Expected ${t}, got ${v}`);
    p++; return v;
  };

  const equiv = (): EvalFn => {
    let l = impl();
    while (peek() === "≡") { eat("≡"); const r = impl(); const a = l, b = r; l = (e) => a(e) === b(e); }
    return l;
  };
  const impl = (): EvalFn => {
    const l = or_();
    if (peek() === "→") { eat("→"); const r = impl(); return (e) => !l(e) || r(e); }
    return l;
  };
  const or_ = (): EvalFn => {
    let l = and_();
    while (peek() === "∨") { eat("∨"); const r = and_(); const a = l, b = r; l = (e) => a(e) || b(e); }
    return l;
  };
  const and_ = (): EvalFn => {
    let l = not_();
    while (peek() === "∧") { eat("∧"); const r = not_(); const a = l, b = r; l = (e) => a(e) && b(e); }
    return l;
  };
  const not_ = (): EvalFn => {
    if (peek() === "¬") { eat("¬"); const inner = not_(); return (e) => !inner(e); }
    return atom();
  };
  const atom = (): EvalFn => {
    const t = peek();
    if (t === "(") { eat("("); const e = equiv(); eat(")"); return e; }
    if (t && t.length === 1 && /[a-zа-я]/.test(t)) { eat(); return (e) => !!e[t]; }
    throw new Error(`Unexpected token ${t}`);
  };

  const fn = equiv();
  if (p !== toks.length) throw new Error(`Trailing tokens: ${toks.slice(p).join(" ")}`);
  return fn;
}

function extractVars(expr: string): string[] {
  let toks: string[];
  try { toks = tokenize(expr); } catch { return []; }
  const seen = new Set(toks.filter((t) => t.length === 1 && /[a-z]/.test(t)));
  return CANON.filter((v) => seen.has(v));
}

type FullRow = Record<string, number>; // includes "F"

function fullTable(expr: string): { vars: string[]; rows: FullRow[] } {
  const vars = extractVars(expr);
  if (!vars.length) return { vars: [], rows: [] };
  const fn = parse(expr);
  const rows: FullRow[] = [];
  const n = vars.length;
  for (let bits = 0; bits < (1 << n); bits++) {
    const env: Record<string, boolean> = {};
    const row: FullRow = {};
    for (let i = 0; i < n; i++) {
      const b = (bits >> (n - 1 - i)) & 1;
      env[vars[i]] = !!b;
      row[vars[i]] = b;
    }
    row["F"] = fn(env) ? 1 : 0;
    rows.push(row);
  }
  return { vars, rows };
}

// ── Puzzle types ─────────────────────────────────────────────────────────────

type VisibleRow = { cells: (0 | 1 | null)[]; F: 0 | 1 };
type Puzzle = { rows: VisibleRow[]; answer: string; vars: string[] };

function permutations<T>(arr: T[]): T[][] {
  if (arr.length <= 1) return [arr.slice()];
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = arr.slice(0, i).concat(arr.slice(i + 1));
    for (const sub of permutations(rest)) out.push([arr[i], ...sub]);
  }
  return out;
}

function rowKey(r: FullRow, vars: string[]): string {
  return vars.map((v) => r[v]).join("");
}

function hasDistinctAssignment(candidates: string[][]): boolean {
  const used = new Set<string>();
  const go = (i: number): boolean => {
    if (i === candidates.length) return true;
    for (const c of candidates[i]) {
      if (used.has(c)) continue;
      used.add(c);
      if (go(i + 1)) return true;
      used.delete(c);
    }
    return false;
  };
  return go(0);
}

function findPermutation(visible: VisibleRow[], full: FullRow[], vars: string[]): string | null {
  if (!vars.length || !visible.length) return null;
  if (visible.some((v) => v.cells.length !== vars.length)) return null;
  let found: string | null = null;
  for (const perm of permutations(vars)) {
    const cands: string[][] = [];
    let ok = true;
    for (const vr of visible) {
      const wanted: Record<string, number> = {};
      vr.cells.forEach((c, i) => { if (c !== null) wanted[perm[i]] = c; });
      const cs = full
        .filter((fr) => fr["F"] === vr.F && Object.entries(wanted).every(([k, val]) => fr[k] === val))
        .map((fr) => rowKey(fr, vars));
      if (!cs.length) { ok = false; break; }
      cands.push(cs);
    }
    if (!ok) continue;
    if (!hasDistinctAssignment(cands)) continue;
    if (found !== null) return null;
    found = perm.join("");
  }
  return found;
}

function generatePuzzle(expr: string, nRows = 3, maxAttempts = 400): Puzzle {
  const { vars, rows: full } = fullTable(expr);
  if (vars.length < 2) throw new Error("Нужно минимум 2 переменные");
  const n = vars.length;
  const f1 = full.filter((r) => r.F === 1);
  const f0 = full.filter((r) => r.F === 0);
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let pool = full;
    if (f1.length && f0.length) {
      pool = Math.random() < 0.45 ? f1 : Math.random() < 0.6 ? f0 : full;
    }
    if (pool.length < nRows) pool = full;
    if (pool.length < nRows) continue;
    const shuffled = pool.slice().sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, nRows);

    const totalCells = nRows * n;
    const hideCount = Math.floor(totalCells * 0.3) + Math.floor(Math.random() * Math.floor(totalCells * 0.25));
    const positions: Array<[number, number]> = [];
    for (let r = 0; r < nRows; r++) for (let c = 0; c < n; c++) positions.push([r, c]);
    positions.sort(() => Math.random() - 0.5);
    const hidden = new Set(positions.slice(0, hideCount).map(([r, c]) => `${r}.${c}`));

    // Avoid rows with everything hidden.
    let bad = false;
    for (let r = 0; r < nRows; r++) {
      let h = 0;
      for (let c = 0; c < n; c++) if (hidden.has(`${r}.${c}`)) h++;
      if (h >= n) { bad = true; break; }
    }
    if (bad) continue;

    const visible: VisibleRow[] = chosen.map((row, r) => ({
      cells: vars.map((v, c) => (hidden.has(`${r}.${c}`) ? null : (row[v] as 0 | 1))),
      F: row["F"] as 0 | 1,
    }));
    const ans = findPermutation(visible, full, vars);
    if (ans) return { rows: visible, answer: ans, vars: vars.slice() };
  }
  throw new Error("Не удалось подобрать однозначную таблицу — упростите выражение");
}

// ── Component ────────────────────────────────────────────────────────────────

type Props = {
  slot: TemplateSlot;
  value: string;
  slotValues: Record<string, string>;
  onChange: (v: string) => void;
};

const DEFAULT_EXPR = "F=(x∨y)∧¬(y≡z)∧¬w";

function parsePuzzle(value: string): Puzzle | null {
  try {
    const obj = JSON.parse(value);
    if (obj && Array.isArray(obj.rows) && obj.rows.length) return obj as Puzzle;
  } catch { /* ignore */ }
  return null;
}

const PALETTE: Array<{ label: string; insert: string; title?: string }> = [
  { label: "∨", insert: "∨", title: "ИЛИ" },
  { label: "∧", insert: "∧", title: "И" },
  { label: "¬", insert: "¬", title: "НЕ" },
  { label: "≡", insert: "≡", title: "эквивалентно" },
  { label: "→", insert: "→", title: "следствие" },
  { label: "(", insert: "(" },
  { label: ")", insert: ")" },
  { label: "w", insert: "w" },
  { label: "x", insert: "x" },
  { label: "y", insert: "y" },
  { label: "z", insert: "z" },
];

export default function TruthTableBuilder({ slotValues, value, onChange }: Props) {
  const initialExpr = (slotValues["expression"] ?? DEFAULT_EXPR);
  const [expr, setExpr] = useState<string>(initialExpr);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(() => parsePuzzle(value));
  const exprRef = useRef<HTMLInputElement>(null);

  // Sync expression slot upward when local expr changes.
  useEffect(() => {
    if (slotValues["expression"] !== expr) {
      // Direct mutation of sibling slot is not possible from here; expression is
      // edited via this input and the parent's slotValues will refresh through
      // its own controlled flow. We persist the expression inside the puzzle
      // JSON as well, so the server's resolver always has both halves.
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expr]);

  const { vars, rows: full, parseError } = useMemo(() => {
    try {
      const t = fullTable(expr);
      return { ...t, parseError: null as string | null };
    } catch (e) {
      return { vars: [] as string[], rows: [] as FullRow[], parseError: (e as Error).message };
    }
  }, [expr]);

  // Re-validate / clamp puzzle whenever expression changes (column count may shift).
  useEffect(() => {
    if (!vars.length) return;
    if (!puzzle || puzzle.vars.join("") !== vars.join("")) {
      try {
        const p = generatePuzzle(expr);
        setPuzzle(p);
      } catch { /* ignore — show error badge */ }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expr, vars.join("")]);

  // Persist to slot value as JSON.
  useEffect(() => {
    if (puzzle) onChange(JSON.stringify({ ...puzzle, expression: expr }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle, expr]);

  const liveAnswer = useMemo(() => {
    if (!puzzle || !vars.length) return null;
    return findPermutation(puzzle.rows, full, vars);
  }, [puzzle, full, vars]);

  function insertSymbol(sym: string) {
    const el = exprRef.current;
    if (!el) { setExpr(expr + sym); return; }
    const start = el.selectionStart ?? expr.length;
    const end = el.selectionEnd ?? expr.length;
    const next = expr.slice(0, start) + sym + expr.slice(end);
    setExpr(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + sym.length;
      el.setSelectionRange(pos, pos);
    });
  }

  function toggleCellHide(rowIdx: number, colIdx: number) {
    if (!puzzle) return;
    const newRows = puzzle.rows.map((r, i) => {
      if (i !== rowIdx) return r;
      const cells = r.cells.slice();
      if (cells[colIdx] === null) {
        // Reveal: pick the value from a full-table row that fits this row's F and other visible cells.
        const wanted: Record<string, number> = {};
        cells.forEach((c, k) => { if (c !== null) wanted[vars[k]] = c; });
        const candidate = full.find((fr) => fr.F === r.F && Object.entries(wanted).every(([k, v]) => fr[k] === v));
        cells[colIdx] = (candidate ? candidate[vars[colIdx]] : 0) as 0 | 1;
      } else {
        cells[colIdx] = null;
      }
      return { ...r, cells };
    });
    setPuzzle({ ...puzzle, rows: newRows });
  }

  function toggleF(rowIdx: number) {
    if (!puzzle) return;
    const target = puzzle.rows[rowIdx].F === 1 ? 0 : 1;
    // Find a full-table row with the new F that doesn't collide with the other visible rows.
    const usedKeys = new Set(
      puzzle.rows.map((r, i) => i === rowIdx ? null : rowKeyFromVisible(r, full, vars))
        .filter(Boolean) as string[],
    );
    const candidate = full.find((fr) => fr.F === target && !usedKeys.has(rowKey(fr, vars)));
    if (!candidate) return;
    const newRow: VisibleRow = {
      F: target as 0 | 1,
      cells: puzzle.rows[rowIdx].cells.map((c, k) => (c === null ? null : (candidate[vars[k]] as 0 | 1))),
    };
    const newRows = puzzle.rows.map((r, i) => (i === rowIdx ? newRow : r));
    setPuzzle({ ...puzzle, rows: newRows });
  }

  function shuffle() {
    try {
      setPuzzle(generatePuzzle(expr));
    } catch { /* parseError already shown */ }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  const cellCls =
    "w-10 h-9 border border-surface-200 text-sm font-mono text-surface-900 hover:bg-brand-500/15 transition-colors";

  return (
    <div className="space-y-3 rounded-xl border border-surface-200 bg-surface-50/50 p-3">
      {/* Expression field */}
      <div className="space-y-2">
        <span className="text-xs text-surface-600">Условие (можно вставить CTRL+V)</span>
        <input
          ref={exprRef}
          value={expr}
          onChange={(e) => setExpr(e.target.value)}
          placeholder="F=(x∨y)∧¬(y≡z)∧¬w"
          className="w-full text-sm border border-surface-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:border-brand-400 text-surface-900 font-mono"
        />
        <div className="flex flex-wrap gap-1">
          {PALETTE.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => insertSymbol(p.insert)}
              title={p.title}
              className="px-2.5 py-1 text-sm font-mono border border-surface-200 rounded-md bg-white hover:border-brand-300 hover:bg-brand-500/15 text-surface-800"
            >
              {p.label}
            </button>
          ))}
        </div>
        {parseError && (
          <p className="text-xs text-rose-600 bg-rose-50 rounded-lg px-2 py-1">
            Ошибка в выражении: {parseError}
          </p>
        )}
      </div>

      {/* Truth-table card */}
      {vars.length > 0 && puzzle && (
        <div className="rounded-lg border border-surface-200 bg-white p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-surface-600">
              Таблица ({vars.length} переменных, всего {full.length} строк)
            </span>
            <button
              type="button"
              onClick={shuffle}
              className="text-xs font-medium px-3 py-1.5 rounded-lg border border-brand-300 bg-brand-500/15 text-brand-700 hover:bg-brand-500/25"
            >
              🎲 Перемешать
            </button>
          </div>

          <table className="border-collapse mx-auto">
            <thead>
              <tr>
                {vars.map((_, i) => (
                  <th key={i} className="w-10 h-7 border border-surface-300 bg-surface-100 text-xs text-surface-400">
                    ?
                  </th>
                ))}
                <th className="w-10 h-7 border border-surface-300 bg-surface-100 text-xs font-bold italic text-surface-700">
                  F
                </th>
              </tr>
            </thead>
            <tbody>
              {puzzle.rows.map((row, ri) => (
                <tr key={ri}>
                  {row.cells.map((c, ci) => (
                    <td key={ci} className="p-0">
                      <button
                        type="button"
                        onClick={() => toggleCellHide(ri, ci)}
                        className={cellCls + " bg-white"}
                        title={c === null ? "Показать" : "Скрыть"}
                      >
                        {c === null ? "" : c}
                      </button>
                    </td>
                  ))}
                  <td className="p-0">
                    <button
                      type="button"
                      onClick={() => toggleF(ri)}
                      className={cellCls + " font-bold bg-surface-50"}
                      title="Переключить F"
                    >
                      {row.F}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex items-center justify-between pt-1">
            <p className="text-[11px] text-surface-500">
              Клик по ячейке — скрыть/показать. Клик по F — 0↔1.
            </p>
            {liveAnswer ? (
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-1">
                ✓ Ответ: <span className="font-mono">{liveAnswer}</span>
              </span>
            ) : (
              <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1">
                ⚠ Решение не единственное — нажмите «Перемешать»
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// helper for toggleF — compute the unique full-row key for a fully-revealed visible row;
// returns null if the visible row has hidden cells (then it could match multiple full rows).
function rowKeyFromVisible(r: VisibleRow, full: FullRow[], vars: string[]): string | null {
  if (r.cells.some((c) => c === null)) {
    // Use any full-row that matches the visible info; if it's ambiguous, skip collision check for that row.
    const wanted: Record<string, number> = {};
    r.cells.forEach((c, k) => { if (c !== null) wanted[vars[k]] = c; });
    const match = full.find((fr) => fr.F === r.F && Object.entries(wanted).every(([k, v]) => fr[k] === v));
    return match ? rowKey(match, vars) : null;
  }
  const env: Record<string, number> = {};
  r.cells.forEach((c, k) => { env[vars[k]] = c as number; });
  return vars.map((v) => env[v]).join("");
}
