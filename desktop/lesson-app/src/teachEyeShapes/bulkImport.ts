/**
 * Массовый импорт виджетов из текста (одна строка — один виджет).
 *
 * Форматы:
 * - mc:Вопрос?|*верный|неверный1|неверный2   (* — правильный вариант)
 * - bin:13   или  binary:42   ( десятичная цель, 8 бит )
 * - code:a();b();c()   фрагменты через ;
 * - match:A|1;B|2   пары через ; слева|справа
 * - truth:2   таблица для 2 переменных (4 строки), решение задаётся в JSON урока при необходимости
 * - grid:8x6   сетка координат 8×6
 */
export type BulkImportItem = {
  widget_type: string;
  title: string;
  config: Record<string, unknown>;
};

function fail(msg: string): { ok: false; error: string } {
  return { ok: false, error: msg };
}

export function parseBulkTeachEyeImport(
  raw: string,
): { ok: true; items: BulkImportItem[] } | { ok: false; error: string } {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));
  const items: BulkImportItem[] = [];
  let i = 0;
  for (const line of lines) {
    i += 1;
    const low = line.toLowerCase();
    if (low.startsWith("mc:") || low.startsWith("choice:")) {
      const rest = line.slice(line.indexOf(":") + 1);
      const parts = rest.split("|").map((s) => s.trim());
      if (parts.length < 2) return fail(`Строка ${i}: mc нужен вопрос и варианты через |`);
      const question = parts[0] ?? "";
      let correct = 0;
      const options: string[] = [];
      for (let k = 1; k < parts.length; k++) {
        let p = parts[k] ?? "";
        if (p.startsWith("*")) {
          correct = options.length;
          p = p.slice(1).trim();
        }
        if (p) options.push(p);
      }
      if (!options.length) return fail(`Строка ${i}: нет вариантов ответа`);
      items.push({
        widget_type: "multiple_choice",
        title: `Вопрос ${items.length + 1}`,
        config: { question, options, correct_index: Math.min(correct, options.length - 1) },
      });
      continue;
    }
    if (low.startsWith("bin:") || low.startsWith("binary:")) {
      const n = parseInt(line.replace(/^[^:]+:/i, "").trim(), 10);
      if (!Number.isFinite(n) || n < 0 || n > 1024)
        return fail(`Строка ${i}: bin:Н — ожидается целое число 0…1024`);
      items.push({
        widget_type: "binary_decomposition",
        title: `Двоичное ${n}`,
        config: { tasks: [{ target_value: n, bit_count: 8 }] },
      });
      continue;
    }
    if (low.startsWith("code:")) {
      const rest = line.slice(line.indexOf(":") + 1);
      const linesArr = rest
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean);
      if (!linesArr.length) return fail(`Строка ${i}: code: ожидаются строки через ;`);
      items.push({
        widget_type: "code_puzzle",
        title: `Код ${items.length + 1}`,
        config: { lines: linesArr },
      });
      continue;
    }
    if (low.startsWith("match:")) {
      const rest = line.slice(line.indexOf(":") + 1);
      const pairsRaw = rest
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean);
      const pairs: Array<{ left: string; right: string }> = [];
      for (const pr of pairsRaw) {
        const [l, r] = pr.split("|").map((s) => s.trim());
        if (!l || !r) return fail(`Строка ${i}: каждая пара match: left|right`);
        pairs.push({ left: l, right: r });
      }
      if (!pairs.length) return fail(`Строка ${i}: нет пар`);
      items.push({
        widget_type: "match_pairs",
        title: `Пары ${items.length + 1}`,
        config: { pairs },
      });
      continue;
    }
    if (low.startsWith("order:")) {
      const rest = line.slice(line.indexOf(":") + 1);
      const steps = rest
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean);
      if (steps.length < 2) return fail(`Строка ${i}: order:шаг1;шаг2;…`);
      items.push({
        widget_type: "algorithm_steps",
        title: `Порядок ${items.length + 1}`,
        config: { steps },
      });
      continue;
    }
    if (low.startsWith("truth:")) {
      const v = parseInt(line.replace(/^[^:]+:/i, "").trim(), 10);
      const vars = v === 3 ? 3 : 2;
      items.push({
        widget_type: "truth_table",
        title: `Таблица ${items.length + 1}`,
        config: { var_count: vars },
      });
      continue;
    }
    if (low.startsWith("grid:")) {
      const m = line.match(/^grid:\s*(\d+)\s*[x×]\s*(\d+)/i);
      if (!m) return fail(`Строка ${i}: grid:8x6 — размеры колонок и строк`);
      const cols = Math.min(24, Math.max(2, parseInt(m[1]!, 10)));
      const rows = Math.min(24, Math.max(2, parseInt(m[2]!, 10)));
      items.push({
        widget_type: "coord_grid",
        title: `Сетка ${cols}×${rows}`,
        config: { cols, rows, cell_size: 28 },
      });
      continue;
    }
    return fail(
      `Строка ${i}: неизвестный префикс. Доступны: mc:, bin:, code:, match:, order:, truth:, grid:`,
    );
  }
  return { ok: true, items };
}
