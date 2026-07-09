import { useEffect, useState, useMemo } from "react";
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  createColumnHelper,
} from "@tanstack/react-table";
import { useBankStore } from "../../stores/bank";
import type { BankTask } from "../../types";

const DIFF_LABELS: Record<string, string> = { easy: "Лёгкое", medium: "Среднее", hard: "Сложное" };
const DIFF_COLORS: Record<string, string> = {
  easy: "bg-emerald-100 text-emerald-700",
  medium: "bg-amber-100 text-amber-700",
  hard: "bg-rose-100 text-rose-700",
};

export default function MyTasksTab({ onEdit }: { onEdit?: (taskId: number) => void } = {}) {
  const { tasks, tasksLoading, fetchTasks, deleteTask } = useBankStore();
  const [globalFilter, setGlobalFilter] = useState("");
  const [filterOge, setFilterOge] = useState<number | null>(null);
  const [filterDiff, setFilterDiff] = useState<string | null>(null);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const filtered = tasks.filter((t) => {
    if (globalFilter && !t.title.toLowerCase().includes(globalFilter.toLowerCase())) return false;
    if (filterOge != null && t.oge_task_number !== filterOge) return false;
    if (filterDiff && t.difficulty !== filterDiff) return false;
    return true;
  });

  async function handleDelete(task: BankTask) {
    if (!confirm(`Удалить задачу «${task.title}»?`)) return;
    await deleteTask(task.id);
    await fetchTasks();
  }

  const columnHelper = createColumnHelper<BankTask>();

  const columns = useMemo(() => [
    columnHelper.accessor("oge_task_number", {
      header: "№ ОГЭ",
      cell: (info) => {
        const val = info.getValue();
        return val ? (
          <span className="text-xs font-bold rounded px-2 py-1 bg-brand-500/25 text-brand-700">
            №{val}
          </span>
        ) : <span className="text-surface-400">—</span>;
      },
    }),
    columnHelper.accessor("title", {
      header: "Название",
      cell: (info) => <span className="text-sm font-medium text-surface-900 line-clamp-2">{info.getValue()}</span>,
    }),
    columnHelper.accessor("difficulty", {
      header: "Сложность",
      cell: (info) => {
        const val = info.getValue();
        return val ? (
          <span className={`text-xs rounded px-2 py-1 ${DIFF_COLORS[val] ?? ""}`}>
            {DIFF_LABELS[val] ?? val}
          </span>
        ) : <span className="text-surface-400">—</span>;
      },
    }),
    columnHelper.accessor("answer_format", {
      header: "Формат ответа",
      cell: (info) => {
        const val = info.getValue();
        return <span className="text-xs text-surface-600">{val ?? "—"}</span>;
      },
    }),
    columnHelper.display({
      id: "actions",
      header: "",
      cell: (info) => (
        <button
          onClick={(e) => { e.stopPropagation(); handleDelete(info.row.original); }}
          className="text-surface-400 hover:text-rose-500 transition-colors px-2"
          title="Удалить"
        >
          ✕
        </button>
      ),
    }),
  ], []);

  const table = useReactTable({
    data: filtered,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="h-full overflow-auto">
      <div className="max-w-5xl mx-auto p-6 space-y-4">
        {/* Filters */}
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="text-xs font-medium text-surface-700 mb-1 block">Поиск</label>
            <input
              type="text"
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder="Поиск по названию..."
              className="w-full px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-surface-700 mb-1 block">Номер ОГЭ</label>
            <select
              value={filterOge ?? ""}
              onChange={(e) => setFilterOge(e.target.value ? Number(e.target.value) : null)}
              className="px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400 bg-white"
            >
              <option value="">Все</option>
              {Array.from({ length: 15 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>№{n}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-surface-700 mb-1 block">Сложность</label>
            <select
              value={filterDiff ?? ""}
              onChange={(e) => setFilterDiff(e.target.value || null)}
              className="px-3 py-2 rounded-xl border border-surface-200 text-sm focus:outline-none focus:border-brand-400 bg-white"
            >
              <option value="">Все</option>
              <option value="easy">Лёгкое</option>
              <option value="medium">Среднее</option>
              <option value="hard">Сложное</option>
            </select>
          </div>
        </div>

        {/* Task table */}
        {tasksLoading ? (
          <div className="flex justify-center py-16">
            <div className="w-7 h-7 border-2 border-brand-300 border-t-brand-500 rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-4xl mb-3">📁</p>
            <p className="font-semibold text-surface-900 text-lg mb-1">Заданий не найдено</p>
            <p className="text-sm text-surface-600">Создайте первое задание во вкладке «Своё задание»</p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-surface-200 overflow-hidden shadow-card">
            <table className="w-full">
              <thead className="bg-surface-50 border-b border-surface-200">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        className="px-4 py-3 text-left text-xs font-semibold text-surface-700 uppercase tracking-wide"
                      >
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => onEdit?.(row.original.id)}
                    className={`border-b border-surface-100 last:border-b-0 hover:bg-brand-500/15/30 transition-colors ${onEdit ? "cursor-pointer" : ""}`}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-4 py-3">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
