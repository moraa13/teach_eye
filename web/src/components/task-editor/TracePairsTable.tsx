import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { api } from "../../api/client";

type PairSet = {
  id: string;
  label: string;
  count: number;
  range: [number, number];
  sample: [number, number][];
};

type Condition = {
  id: string;
  label: string;
  difficulty: string;
};

type TableRow = {
  pair_set_id: string;
  pair_set_label: string;
  condition_id: string;
  condition_label: string;
  difficulty: string;
  pairs: [number, number][];
  pairs_str: string;
  answer: string;
  count: number;
};

type Props = {
  onSelect?: (traceJson: string) => void;
};

export default function TracePairsTable({ onSelect }: Props) {
  const [pairSets, setPairSets] = useState<PairSet[]>([]);
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [table, setTable] = useState<TableRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRow, setSelectedRow] = useState<TableRow | null>(null);
  const [filterDifficulty, setFilterDifficulty] = useState<string>("");
  const [filterPairSet, setFilterPairSet] = useState<string>("");

  useEffect(() => {
    Promise.all([
      api.get<PairSet[]>("/trace-pairs/sets"),
      api.get<Condition[]>("/trace-pairs/conditions"),
      api.get<TableRow[]>("/trace-pairs/table"),
    ])
      .then(([sets, conds, tbl]) => {
        setPairSets(sets);
        setConditions(conds);
        setTable(tbl);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = table.filter((row) => {
    if (filterDifficulty && row.difficulty !== filterDifficulty) return false;
    if (filterPairSet && row.pair_set_id !== filterPairSet) return false;
    return true;
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-500" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-surface-900">
          Таблица пар для задания №6
        </h3>
        <div className="flex items-center gap-2">
          <select
            value={filterPairSet}
            onChange={(e) => setFilterPairSet(e.target.value)}
            className="text-xs border border-surface-200 rounded-lg px-2 py-1"
          >
            <option value="">Все наборы</option>
            {pairSets.map((ps) => (
              <option key={ps.id} value={ps.id}>
                {ps.label}
              </option>
            ))}
          </select>
          <select
            value={filterDifficulty}
            onChange={(e) => setFilterDifficulty(e.target.value)}
            className="text-xs border border-surface-200 rounded-lg px-2 py-1"
          >
            <option value="">Все сложности</option>
            <option value="easy">Лёгкие</option>
            <option value="medium">Средние</option>
            <option value="hard">Сложные</option>
          </select>
        </div>
      </div>

      <div className="text-xs text-surface-500">
        {pairSets.length} наборов × {conditions.length} условий = {table.length} комбинаций
        {filtered.length !== table.length && ` (показано: ${filtered.length})`}
      </div>

      <div className="max-h-[400px] overflow-y-auto border border-surface-200 rounded-xl">
        <table className="w-full text-xs">
          <thead className="bg-surface-50 sticky top-0">
            <tr>
              <th className="text-left px-3 py-2 font-medium text-surface-600">Набор пар</th>
              <th className="text-left px-3 py-2 font-medium text-surface-600">Условие</th>
              <th className="text-center px-3 py-2 font-medium text-surface-600">Сложн.</th>
              <th className="text-center px-3 py-2 font-medium text-surface-600">Ответ</th>
              <th className="text-center px-3 py-2 font-medium text-surface-600">Действие</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-100">
            {filtered.map((row, i) => (
              <tr
                key={i}
                className={`hover:bg-surface-50 transition-colors ${
                  selectedRow === row ? "bg-brand-500/15" : ""
                }`}
              >
                <td className="px-3 py-2">
                  <span className="font-medium text-surface-900">{row.pair_set_label}</span>
                  <span className="text-surface-400 ml-1">({row.count} пар)</span>
                </td>
                <td className="px-3 py-2">
                  <span className="text-surface-700">{row.condition_label}</span>
                </td>
                <td className="px-3 py-2 text-center">
                  <span
                    className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${
                      row.difficulty === "easy"
                        ? "bg-emerald-100 text-emerald-700"
                        : row.difficulty === "medium"
                        ? "bg-amber-100 text-amber-700"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {row.difficulty === "easy" ? "лёгко" : row.difficulty === "medium" ? "средне" : "сложно"}
                  </span>
                </td>
                <td className="px-3 py-2 text-center">
                  <span className="font-bold text-brand-600">{row.answer}</span>
                </td>
                <td className="px-3 py-2 text-center">
                  <button
                    onClick={() => {
                      setSelectedRow(row);
                      const traceJson = JSON.stringify({
                        mode: "count",
                        terms: getConditionTerms(row.condition_id),
                        joins: getConditionJoins(row.condition_id),
                        pairs: row.pairs_str,
                      });
                      onSelect?.(traceJson);
                    }}
                    className="text-xs px-2 py-1 rounded-lg bg-brand-500 text-white hover:bg-brand-600 transition-colors"
                  >
                    Выбрать
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AnimatePresence>
        {selectedRow && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="bg-surface-50 rounded-xl p-4 border border-surface-200"
          >
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-surface-700">
                Выбранные пары ({selectedRow.count}):
              </h4>
              <button
                onClick={() => setSelectedRow(null)}
                className="text-surface-400 hover:text-surface-600 text-sm"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-5 gap-2 text-xs">
              {selectedRow.pairs.map(([s, t], i) => (
                <div
                  key={i}
                  className="bg-white rounded-lg px-2 py-1 text-center border border-surface-200"
                >
                  <span className="text-surface-600">({s}, {t})</span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function getConditionTerms(conditionId: string): any[] {
  const termsMap: Record<string, any[]> = {
    s_greater: [{ var: "s", op: ">", value: 10 }],
    t_greater: [{ var: "t", op: ">", value: 10 }],
    s_or_t_greater: [
      { var: "s", op: ">", value: 10 },
      { var: "t", op: ">", value: 10 },
    ],
    s_and_t_greater: [
      { var: "s", op: ">", value: 10 },
      { var: "t", op: ">", value: 10 },
    ],
    sum_greater: [{ var: "s+t", op: ">", value: 20 }],
    s_greater_t: [{ var: "s", op: ">", value: "t" }],
    s_equals_t: [{ var: "s", op: "==", value: "t" }],
    even_s: [{ var: "s", op: "%", value: 2, eq: 0 }],
    both_even: [
      { var: "s", op: "%", value: 2, eq: 0 },
      { var: "t", op: "%", value: 2, eq: 0 },
    ],
    range_check: [
      { var: "s", op: ">=", value: 5 },
      { var: "s", op: "<=", value: 15 },
    ],
  };
  return termsMap[conditionId] || [];
}

function getConditionJoins(conditionId: string): string[] {
  const joinsMap: Record<string, string[]> = {
    s_greater: [],
    t_greater: [],
    s_or_t_greater: ["ИЛИ"],
    s_and_t_greater: ["И"],
    sum_greater: [],
    s_greater_t: [],
    s_equals_t: [],
    even_s: [],
    both_even: ["И"],
    range_check: ["И"],
  };
  return joinsMap[conditionId] || [];
}
