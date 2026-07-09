import { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import Table from "rc-table";
import { scheduleApi, lessonApi } from "../../api";
import type { ScheduleEntry, BankTask } from "../../types";
import TeacherLayout from "../../components/TeacherLayout";
import { useLessonsStore } from "../../stores/lessons";
import { useBankStore } from "../../stores/bank";

const WEEKDAY_NAMES = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const LESSON_TIMES = ["8:30", "9:30", "10:30", "11:30", "12:35", "13:40", "14:45", "15:40", "16:35", "17:30"];

type RowData = {
  key: string;
  day: string;
  weekday: number;
  cells: Record<number, ScheduleEntry | null>;
};

export default function TeacherSchedule() {
  const nav = useNavigate();
  const [schedule, setSchedule] = useState<ScheduleEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const { lessons, fetchLessons, createLesson } = useLessonsStore();
  const { tasks, fetchTasks } = useBankStore();

  const [picker, setPicker] = useState<{ weekday: number; lessonNumber: number; existingId?: number } | null>(null);
  const [taskPicker, setTaskPicker] = useState<{ lessonId: number; lessonTitle: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    fetchLessons();
    fetchSchedule();
  }, [fetchLessons]);

  useEffect(() => {
    if (taskPicker) {
      fetchTasks();
    }
  }, [taskPicker, fetchTasks]);

  async function fetchSchedule() {
    setLoading(true);
    try {
      const data = await scheduleApi.list();
      setSchedule(data);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }

  const cellMap = useMemo(() => {
    const map = new Map<string, ScheduleEntry>();
    for (const e of schedule) {
      map.set(`${e.weekday}-${e.lesson_number}`, e);
    }
    return map;
  }, [schedule]);

  const data = useMemo<RowData[]>(() => {
    return WEEKDAY_NAMES.map((day, weekday) => ({
      key: day,
      day,
      weekday,
      cells: Array.from({ length: 10 }, (_, i) => cellMap.get(`${weekday}-${i + 1}`) ?? null),
    }));
  }, [cellMap]);

  const columns = useMemo(() => [
    {
      title: "",
      dataIndex: "day",
      key: "day",
      width: 80,
      fixed: "left" as const,
      render: (day: string) => (
        <div className="font-bold text-surface-900 text-lg text-center py-2">{day}</div>
      ),
    },
    ...Array.from({ length: 10 }, (_, i) => ({
      title: (
        <div className="text-center py-2">
          <p className="text-lg font-bold text-surface-900 leading-tight">{i + 1}</p>
          <p className="text-[10px] text-surface-500">{LESSON_TIMES[i]}</p>
        </div>
      ),
      dataIndex: `cell_${i}`,
      key: `lesson_${i + 1}`,
      width: 120,
      render: (_: unknown, record: RowData) => {
        const entry = record.cells[i];
        const weekday = record.weekday;
        const lessonNumber = i + 1;

        return entry ? (
          <div className="relative group">
            <button
              onClick={() => nav(`/teacher/board?lesson=${entry.lesson_id}`)}
              className="w-full h-24 rounded-xl bg-brand-500/25 hover:bg-brand-200 transition-colors flex flex-col items-center justify-center gap-1 p-2"
              title="Открыть редактор урока"
            >
              <p className="text-sm font-bold text-brand-700 truncate w-full text-center leading-tight">
                {entry.lesson_title ?? "Урок"}
              </p>
              <p className="text-xs text-brand-500 truncate w-full text-center">
                {entry.class_name}{entry.room ? ` · ${entry.room}` : ""}
              </p>
              <span className="text-[10px] text-brand-400 opacity-0 group-hover:opacity-100 transition-opacity mt-1">
                 Редактировать
              </span>
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setTaskPicker({ lessonId: entry.lesson_id, lessonTitle: entry.lesson_title ?? "" });
              }}
              className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity hover:bg-emerald-600 shadow-md flex items-center justify-center"
              title="Добавить задание из банка"
            >
              +
            </button>
          </div>
        ) : (
          <button
            onClick={() => setPicker({ weekday, lessonNumber })}
            className="w-full h-24 rounded-xl border-2 border-dashed border-surface-200 hover:border-brand-300 hover:bg-brand-500/15/20 transition-colors flex items-center justify-center text-surface-300 hover:text-brand-400 text-2xl"
          >
            +
          </button>
        );
      },
    })),
  ], [nav]);

  async function handlePickLesson(lessonId: number) {
    if (!picker) return;
    setSaving(true);
    try {
      if (picker.existingId) {
        await scheduleApi.update(picker.existingId, { lesson_id: lessonId });
      } else {
        const lesson = lessons.find((l) => l.id === lessonId);
        const className = lesson?.title?.split(/\s+/).pop() ?? "—";
        await scheduleApi.create({
          lesson_id: lessonId,
          class_name: className,
          weekday: picker.weekday,
          lesson_number: picker.lessonNumber,
          room: "4.21",
        });
      }
      setToast("Урок привязан!");
      setPicker(null);
      fetchSchedule();
    } catch {
      setToast("Ошибка");
    } finally {
      setSaving(false);
      setTimeout(() => setToast(null), 2000);
    }
  }

  async function handleCreateAndOpen() {
    if (!picker) return;
    setSaving(true);
    try {
      const lesson = await createLesson({
        title: `Урок ${picker.lessonNumber} (${WEEKDAY_NAMES[picker.weekday]})`,
        topic: "",
        grade_band: "",
        scenes: [{ title: "Сцена 1", notes_text: "", widgets: [] }],
      });
      const lessonId = (lesson as any).id;
      const className = `Класс`;
      await scheduleApi.create({
        lesson_id: lessonId,
        class_name: className,
        weekday: picker.weekday,
        lesson_number: picker.lessonNumber,
        room: "4.21",
      });
      setToast("Урок создан!");
      setPicker(null);
      fetchSchedule();
      nav(`/teacher/board?lesson=${lessonId}`);
    } catch {
      setToast("Ошибка создания");
    } finally {
      setSaving(false);
      setTimeout(() => setToast(null), 2000);
    }
  }

  async function handleClearCell(entry: ScheduleEntry) {
    try {
      await scheduleApi.delete(entry.id);
      fetchSchedule();
    } catch { /* ignore */ }
  }

  async function handleAddTaskToLesson(task: BankTask) {
    if (!taskPicker) return;
    setSaving(true);
    try {
      // Get current lesson
      const lesson = lessons.find((l) => l.id === taskPicker.lessonId);
      if (!lesson) {
        setToast("Урок не найден");
        return;
      }

      // Add widget to first scene
      const scenes = lesson.scenes || [];
      if (scenes.length === 0) {
        setToast("В уроке нет сцен");
        return;
      }

      const firstScene = scenes[0];
      const newWidget = {
        widget_type: "short_answer",
        title: task.title,
        order_index: (firstScene.widgets?.length ?? 0),
        config: {
          task_id: task.id,
          prompt: task.title,
          answer_format: task.answer_format ?? "string",
          oge_task_number: task.oge_task_number,
          reward_tenths: 10,
          server_graded: true,
        },
      };

      const updatedScenes = scenes.map((scene, idx) =>
        idx === 0
          ? { ...scene, widgets: [...(scene.widgets ?? []), newWidget] }
          : scene
      );

      await lessonApi.update(taskPicker.lessonId, { scenes: updatedScenes });
      setToast("Задание добавлено в урок!");
      setTaskPicker(null);
      fetchLessons();
    } catch {
      setToast("Ошибка добавления");
    } finally {
      setSaving(false);
      setTimeout(() => setToast(null), 2000);
    }
  }

  return (
    <TeacherLayout title="Расписание">
      <div className="flex-1 flex flex-col items-center p-6 overflow-y-auto">
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className={`fixed top-4 right-4 z-50 px-4 py-2 rounded-xl text-sm font-medium shadow-lg ${
                toast.includes("Ошибка") ? "bg-rose-500 text-white" : "bg-emerald-500 text-white"
              }`}
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>

        {loading ? (
          <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
        ) : (
          <div className="w-[90%]">
            <div className="bg-white rounded-2xl border border-surface-200 overflow-hidden shadow-sm">
              <Table
                columns={columns}
                data={data}
                showHeader={true}
                rowKey="key"
                className="schedule-table"
                components={{
                  header: {
                    wrapper: (props: React.HTMLAttributes<HTMLTableSectionElement>) => (
                      <thead {...props} className="bg-surface-50" />
                    ),
                    row: (props: React.HTMLAttributes<HTMLTableRowElement>) => (
                      <tr {...props} className="border-b border-surface-200" />
                    ),
                    cell: (props: React.HTMLAttributes<HTMLTableCellElement>) => (
                      <th {...props} className="border-r border-surface-200 last:border-r-0 p-0" />
                    ),
                  },
                  body: {
                    wrapper: (props: React.HTMLAttributes<HTMLTableSectionElement>) => (
                      <tbody {...props} />
                    ),
                    row: (props: React.HTMLAttributes<HTMLTableRowElement>) => (
                      <tr {...props} className="border-b border-surface-200 last:border-b-0" />
                    ),
                    cell: (props: React.HTMLAttributes<HTMLTableCellElement>) => (
                      <td {...props} className="border-r border-surface-200 last:border-r-0 p-1 bg-white" />
                    ),
                  },
                }}
              />
            </div>
          </div>
        )}
      </div>

      <AnimatePresence>
        {picker && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 backdrop-blur-sm"
            onClick={(e) => { if (e.target === e.currentTarget) setPicker(null); }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              className="w-full max-w-lg mx-4 bg-white rounded-2xl shadow-2xl overflow-hidden max-h-[80vh] flex flex-col"
            >
              <div className="bg-brand-500 px-6 py-4 text-white">
                <p className="text-xs font-medium text-brand-200 uppercase tracking-wide mb-1">
                  {WEEKDAY_NAMES[picker.weekday]} · {picker.lessonNumber} урок
                </p>
                <p className="font-semibold text-lg">Выбери или создай урок</p>
              </div>

              <div className="flex-1 overflow-auto p-4 space-y-2">
                <button
                  onClick={handleCreateAndOpen}
                  disabled={saving}
                  className="w-full text-left p-4 rounded-xl border-2 border-dashed border-brand-300 bg-brand-500/15 hover:bg-brand-500/25 transition-colors disabled:opacity-40"
                >
                  <p className="font-semibold text-brand-700">+ Создать новый урок</p>
                  <p className="text-xs text-brand-600 mt-1">Откроется редактор для добавления материала</p>
                </button>

                <div className="py-2">
                  <p className="text-xs font-semibold text-surface-700 uppercase tracking-wide mb-2">Или выбери существующий:</p>
                </div>

                {lessons.length === 0 ? (
                  <p className="text-center text-surface-500 py-8">Уроков пока нет</p>
                ) : (
                  lessons.map((lesson) => (
                    <button
                      key={lesson.id}
                      onClick={() => handlePickLesson(lesson.id)}
                      disabled={saving}
                      className="w-full text-left p-3 rounded-xl border border-surface-200 hover:border-brand-400 hover:bg-brand-500/15/30 transition-colors disabled:opacity-40"
                    >
                      <p className="font-medium text-surface-900">{lesson.title}</p>
                      {lesson.topic && <p className="text-xs text-surface-500 mt-0.5">{lesson.topic}</p>}
                    </button>
                  ))
                )}
              </div>

              <div className="border-t border-surface-200 p-4 flex gap-2">
                {picker.existingId && (
                  <button
                    onClick={() => {
                      const entry = cellMap.get(`${picker.weekday}-${picker.lessonNumber}`);
                      if (entry) handleClearCell(entry);
                      setPicker(null);
                    }}
                    className="px-4 py-2 rounded-xl border border-rose-200 text-rose-600 text-sm font-medium hover:bg-rose-50"
                  >
                    Очистить
                  </button>
                )}
                <button
                  onClick={() => setPicker(null)}
                  className="flex-1 py-2 rounded-xl border border-surface-200 text-surface-700 text-sm font-medium hover:bg-surface-50"
                >
                  Отмена
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Task picker modal */}
      <AnimatePresence>
        {taskPicker && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 backdrop-blur-sm"
            onClick={(e) => { if (e.target === e.currentTarget) setTaskPicker(null); }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              className="w-full max-w-2xl mx-4 bg-white rounded-2xl shadow-2xl overflow-hidden max-h-[80vh] flex flex-col"
            >
              <div className="bg-emerald-500 px-6 py-4 text-white">
                <p className="text-xs font-medium text-emerald-200 uppercase tracking-wide mb-1">
                  Добавить задание в урок
                </p>
                <p className="font-semibold text-lg">{taskPicker.lessonTitle}</p>
              </div>

              <div className="flex-1 overflow-auto p-4 space-y-2">
                {tasks.length === 0 ? (
                  <p className="text-center text-surface-500 py-8">Заданий в банке пока нет</p>
                ) : (
                  tasks.map((task) => (
                    <button
                      key={task.id}
                      onClick={() => handleAddTaskToLesson(task)}
                      disabled={saving}
                      className="w-full text-left p-3 rounded-xl border border-surface-200 hover:border-emerald-400 hover:bg-emerald-50/30 transition-colors disabled:opacity-40"
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-surface-900">{task.title}</p>
                          <div className="flex items-center gap-2 mt-1">
                            {task.oge_task_number && (
                              <span className="text-xs px-1.5 py-0.5 rounded bg-brand-500/25 text-brand-700">
                                №{task.oge_task_number}
                              </span>
                            )}
                            {task.difficulty && (
                              <span className={`text-xs px-1.5 py-0.5 rounded ${
                                task.difficulty === "easy" ? "bg-emerald-100 text-emerald-700" :
                                task.difficulty === "medium" ? "bg-amber-100 text-amber-700" :
                                "bg-rose-100 text-rose-700"
                              }`}>
                                {task.difficulty === "easy" ? "Лёгкое" : task.difficulty === "medium" ? "Среднее" : "Сложное"}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>

              <div className="border-t border-surface-200 p-4">
                <button
                  onClick={() => setTaskPicker(null)}
                  className="w-full py-2 rounded-xl border border-surface-200 text-surface-700 text-sm font-medium hover:bg-surface-50"
                >
                  Отмена
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </TeacherLayout>
  );
}
