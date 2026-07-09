/**
 * Рендер таблицы из учебника: header sticky, зебра, моноширинный шрифт для числовых
 * вариантов (code-trace). Стиль единый для редактора, превью и ученика.
 */
type Props = {
  headers?: string[];
  rows: string[][];
  caption?: string;
  /** "data" — обычная таблица; "code-trace" — таблица трассировки кода (моноширинный, выравнивание вправо). */
  variant?: "data" | "code-trace";
  width?: number;
};

export default function TableBlock({ headers, rows, caption, variant = "data", width }: Props) {
  const mono = variant === "code-trace";
  return (
    <figure
      style={{ width: width ?? undefined }}
      className="rounded-xl border border-surface-200 bg-white shadow-sm overflow-hidden"
    >
      <div className="overflow-x-auto">
        <table className={`w-full border-collapse text-sm ${mono ? "font-mono" : ""}`}>
          {headers && headers.length > 0 && (
            <thead className="bg-surface-100 text-surface-700">
              <tr>
                {headers.map((h, i) => (
                  <th
                    key={i}
                    className={`px-3 py-2 text-left text-xs font-semibold border-b border-surface-200 ${
                      mono ? "text-right" : ""
                    }`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((row, ri) => (
              <tr
                key={ri}
                className={ri % 2 === 0 ? "bg-white" : "bg-surface-50"}
              >
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    className={`px-3 py-2 text-surface-800 border-b border-surface-100 ${
                      mono ? "text-right tabular-nums" : ""
                    }`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {caption && (
        <figcaption className="px-3 py-2 text-xs italic text-surface-600 border-t border-surface-100">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
