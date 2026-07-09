import { useState } from "react";

/**
 * Код-листинг учебника: моноширинный, подсветка номеров строк, бейдж языка, кнопка «копировать».
 * Без подсветки синтаксиса — для MVP достаточно tabular monospace + цветной gutter; настоящий
 * highlighter (shiki) подключаем позже отдельной задачей, чтобы не тащить ~200КБ в основной бандл.
 */
type Props = {
  code: string;
  lang?: string;
  caption?: string;
  width?: number;
};

export default function CodeBlock({ code, lang, caption, width }: Props) {
  const [copied, setCopied] = useState(false);
  const lines = code.replace(/\r\n/g, "\n").split("\n");
  // Хвостовая пустая строка из split — обрезаем для аккуратного gutter'а.
  while (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  const langLabel = (lang || "code").toLowerCase();

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* ignore */ }
  }

  return (
    <figure
      style={{ width: width ?? undefined }}
      className="rounded-xl border border-surface-200 bg-surface-900 shadow-sm overflow-hidden text-sm"
    >
      <header className="flex items-center justify-between px-3 py-1.5 bg-surface-800 text-surface-300 text-[11px]">
        <span className="uppercase tracking-wider font-semibold text-surface-400">{langLabel}</span>
        <button
          onClick={copy}
          className="text-[11px] px-2 py-0.5 rounded hover:bg-surface-700 transition-colors"
          title="Скопировать код"
        >
          {copied ? "Скопировано ✓" : "Копировать"}
        </button>
      </header>
      <div className="overflow-x-auto">
        <pre className="font-mono text-[13px] leading-snug text-surface-50 px-0 py-2">
          {lines.map((line, i) => (
            <div key={i} className="flex">
              <span className="select-none px-3 text-right text-surface-500 border-r border-surface-700/60" style={{ minWidth: 40 }}>
                {i + 1}
              </span>
              <span className="px-3 whitespace-pre">{line || " "}</span>
            </div>
          ))}
        </pre>
      </div>
      {caption && (
        <figcaption className="px-3 py-2 text-xs italic text-surface-300 border-t border-surface-700 bg-surface-800">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
