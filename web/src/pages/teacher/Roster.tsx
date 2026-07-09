import { useEffect, useState, useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  useReactTable,
  getCoreRowModel,
  getFilteredRowModel,
  flexRender,
  createColumnHelper,
} from "@tanstack/react-table";
import TeacherLayout from "../../components/TeacherLayout";
import { useRosterStore } from "../../stores/roster";
import type { RosterStudent } from "../../api";

export default function Roster() {
  const {
    classes, students, selectedClass,
    studentsLoading,
    fetchClasses, fetchStudents, setSelectedClass,
    createStudent, deleteStudent, setPin, importStudents,
  } = useRosterStore();

  const [newName, setNewName] = useState("");
  const [importing, setImporting] = useState(false);
  const [importText, setImportText] = useState("");
  // The freshly-issued PIN is shown once, prominently — the teacher must relay it now.
  const [revealedPin, setRevealedPin] = useState<{ name: string; pin: string } | null>(null);
  const [error, setError] = useState("");

  // Fetch classes on mount.
  useEffect(() => {
    fetchClasses();
  }, [fetchClasses]);

  // Fetch students when selected class changes.
  useEffect(() => {
    if (selectedClass) fetchStudents(selectedClass);
  }, [selectedClass, fetchStudents]);

  async function addStudent(e: React.FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name || !selectedClass) {
      setError("Выберите класс и введите имя");
      return;
    }
    setError("");
    try {
      await createStudent(name, selectedClass);
      setNewName("");
    } catch (err) {
      setError(err instanceof Error && err.message.includes("409") ? "Такой ученик уже есть" : "Не удалось добавить");
    }
  }

  async function issuePin(s: RosterStudent) {
    const r = await setPin(s.id);
    setRevealedPin({ name: r.name, pin: r.pin });
  }

  async function removeStudent(s: RosterStudent) {
    if (!confirm(`Удалить ученика «${s.name}» из ростера?`)) return;
    await deleteStudent(s.id);
  }

  async function runImport() {
    // Each line: "Имя Фамилия, 9А"  (class optional — falls back to the selected class).
    const items = importText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [name, cls] = line.split(/[,;\t]/).map((p) => p.trim());
        return { name, class_name: (cls || selectedClass).toUpperCase() };
      })
      .filter((it) => it.name && it.class_name);
    if (items.length === 0) return;
    const r = await importStudents(items);
    setImportText("");
    setImporting(false);
    setError(`Импорт: добавлено ${r.created}, пропущено ${r.skipped}`);
  }

  // TanStack Table for student list
  const columnHelper = createColumnHelper<RosterStudent>();
  const [globalFilter, setGlobalFilter] = useState("");

  const columns = useMemo(() => [
    columnHelper.accessor("name", {
      header: "Ученик",
      cell: (info) => {
        const s = info.row.original;
        return (
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-brand-500/25 flex items-center justify-center text-brand-600 font-bold text-sm shrink-0">
              {s.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="font-medium text-surface-900 truncate">{s.name}</p>
              <p className="text-xs text-surface-700">{s.class_name || "без класса"}</p>
            </div>
          </div>
        );
      },
    }),
    columnHelper.accessor("class_name", {
      header: "Класс",
      cell: (info) => <span className="text-sm text-surface-700">{info.getValue() || "—"}</span>,
    }),
    columnHelper.accessor("has_pin", {
      header: "PIN",
      cell: (info) => (
        <span
          className={`text-xs px-2.5 py-1 rounded-full ${
            info.getValue() ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
          }`}
        >
          {info.getValue() ? "выдан" : "нет"}
        </span>
      ),
    }),
    columnHelper.display({
      id: "actions",
      header: "",
      cell: (info) => {
        const s = info.row.original;
        return (
          <div className="flex items-center gap-2">
            <button
              onClick={(e) => { e.stopPropagation(); issuePin(s); }}
              className="text-sm px-3 py-1.5 rounded-lg border border-surface-200 hover:border-brand-400 text-surface-700 transition-colors whitespace-nowrap"
            >
              {s.has_pin ? "Сбросить" : "Выдать"}
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); removeStudent(s); }}
              className="text-sm px-2.5 py-1.5 rounded-lg text-surface-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
              title="Удалить"
            >
              ✕
            </button>
          </div>
        );
      },
    }),
  ], []);

  const table = useReactTable({
    data: students,
    columns,
    state: { globalFilter },
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <TeacherLayout title="Ученики">
      <div className="max-w-3xl mx-auto p-6 space-y-5">
        {/* PIN reveal banner */}
        <AnimatePresence>
          {revealedPin && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="rounded-2xl bg-brand-500/15 border border-brand-200 px-5 py-4 flex items-center justify-between"
            >
              <div>
                <p className="text-sm text-surface-700">
                  PIN для <span className="font-semibold text-surface-900">{revealedPin.name}</span> —
                  запишите, он больше не покажется:
                </p>
                <p className="text-3xl font-mono font-bold text-brand-700 tracking-[0.3em] mt-1">
                  {revealedPin.pin}
                </p>
              </div>
              <button
                onClick={() => setRevealedPin(null)}
                className="text-sm text-surface-700 hover:text-surface-900 px-3 py-1.5 rounded-lg hover:bg-white transition-colors"
              >
                Готово
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Controls */}
        <div className="flex items-center gap-3 flex-wrap">
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="px-4 py-2.5 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none bg-white"
          >
            <option value="">Все классы</option>
            {classes.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <form onSubmit={addStudent} className="flex items-center gap-2 flex-1 min-w-[260px]">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={selectedClass ? `Новый ученик в ${selectedClass}` : "Сначала выберите класс"}
              disabled={!selectedClass}
              className="flex-1 px-4 py-2.5 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none disabled:bg-surface-50"
            />
            <button
              type="submit"
              disabled={!selectedClass || !newName.trim()}
              className="px-4 py-2.5 rounded-xl bg-brand-500 text-white font-medium hover:bg-brand-600 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              + Добавить
            </button>
          </form>

          <button
            onClick={() => setImporting((v) => !v)}
            className="px-4 py-2.5 rounded-xl border border-surface-200 hover:border-brand-400 text-surface-700 font-medium transition-colors"
          >
            Импорт списком
          </button>
        </div>

        {error && <p className="text-sm text-surface-700">{error}</p>}

        {/* Import box */}
        <AnimatePresence>
          {importing && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="rounded-2xl border border-surface-200 bg-white p-4 space-y-3">
                <p className="text-xs text-surface-700">
                  По строке на ученика: <span className="font-mono">Имя Фамилия, 9А</span>. Класс
                  можно опустить — подставится выбранный сверху.
                </p>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  rows={6}
                  placeholder={"Иванов Иван, 9А\nПетрова Мария, 9А"}
                  className="w-full px-3 py-2 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none font-mono text-sm"
                />
                <button
                  onClick={runImport}
                  disabled={!importText.trim()}
                  className="px-4 py-2 rounded-xl bg-brand-500 text-white font-medium hover:bg-brand-600 disabled:opacity-40 transition-colors"
                >
                  Импортировать
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Student list */}
        <div className="space-y-3">
          {/* Search */}
          <input
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder="Поиск по имени..."
            className="w-full px-4 py-2.5 rounded-xl border border-surface-200 focus:border-brand-400 focus:outline-none"
          />

          {studentsLoading ? (
            <p className="text-surface-700 text-sm py-8 text-center">Загрузка…</p>
          ) : students.length === 0 ? (
            <p className="text-surface-700 text-sm py-8 text-center">
              {selectedClass ? `В классе ${selectedClass} пока нет учеников.` : "Ростер пуст — добавьте учеников."}
            </p>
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
                      className="border-b border-surface-100 last:border-b-0 hover:bg-brand-500/15/30 transition-colors"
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
    </TeacherLayout>
  );
}
