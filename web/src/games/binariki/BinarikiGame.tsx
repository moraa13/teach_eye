import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";

type Cell = 0 | 1 | null;

type Puzzle = {
  size: number;
  initial: Cell[][];
  solution: number[][];
};

const PUZZLES: Puzzle[] = [
  {
    size: 6,
    initial: [
      [null, 1, null, 0, null, 1],
      [1, null, 0, null, 1, null],
      [null, 0, null, 1, null, 0],
      [0, null, 1, null, 0, null],
      [null, 1, null, 0, null, 1],
      [1, null, 0, null, 1, null],
    ],
    solution: [
      [0, 1, 1, 0, 0, 1],
      [1, 0, 0, 1, 1, 0],
      [0, 0, 1, 1, 0, 0],
      [0, 1, 1, 0, 0, 1],
      [1, 1, 0, 0, 1, 0],
      [1, 0, 0, 1, 1, 0],
    ],
  },
  {
    size: 6,
    initial: [
      [1, null, 0, null, 1, null],
      [null, 0, null, 1, null, 0],
      [0, null, 1, null, 0, null],
      [null, 1, null, 0, null, 1],
      [1, null, 0, null, 1, null],
      [null, 0, null, 1, null, 0],
    ],
    solution: [
      [1, 0, 0, 1, 1, 0],
      [0, 0, 1, 1, 0, 0],
      [0, 1, 1, 0, 0, 1],
      [1, 1, 0, 0, 1, 0],
      [1, 0, 0, 1, 1, 0],
      [0, 0, 1, 1, 0, 0],
    ],
  },
];

type Props = {
  onExit: () => void;
};

export default function BinarikiGame({ onExit }: Props) {
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [grid, setGrid] = useState<Cell[][]>([]);
  const [startTime, setStartTime] = useState<number>(0);
  const [solved, setSolved] = useState(false);
  const [bestTime, setBestTime] = useState<string | null>(null);

  const puzzle = PUZZLES[puzzleIdx];

  useEffect(() => {
    setGrid(puzzle.initial.map((row) => [...row]));
    setStartTime(Date.now());
    setSolved(false);
    const saved = localStorage.getItem(`teacheye-best-binariki`);
    setBestTime(saved);
  }, [puzzleIdx]);

  const checkSolution = useCallback(
    (g: Cell[][]) => {
      for (let r = 0; r < puzzle.size; r++) {
        for (let c = 0; c < puzzle.size; c++) {
          if (g[r][c] !== puzzle.solution[r][c]) return false;
        }
      }
      return true;
    },
    [puzzle],
  );

  const handleCellClick = (r: number, c: number) => {
    if (puzzle.initial[r][c] !== null || solved) return;
    const newGrid = grid.map((row) => [...row]);
    const current = newGrid[r][c];
    newGrid[r][c] = current === null ? 0 : current === 0 ? 1 : null;
    setGrid(newGrid);

    if (checkSolution(newGrid)) {
      setSolved(true);
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      const timeStr = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
      const prev = localStorage.getItem(`teacheye-best-binariki`);
      if (!prev || elapsed < parseInt(prev)) {
        localStorage.setItem(`teacheye-best-binariki`, String(elapsed));
        setBestTime(timeStr);
      }
    }
  };

  const handleReset = () => {
    setGrid(puzzle.initial.map((row) => [...row]));
    setStartTime(Date.now());
    setSolved(false);
  };

  const handleNext = () => {
    setPuzzleIdx((puzzleIdx + 1) % PUZZLES.length);
  };

  return (
    <div className="h-screen bg-surface-50 flex flex-col">
      <header className="bg-white border-b border-surface-200 px-4 py-3 flex items-center justify-between">
        <button
          onClick={onExit}
          className="text-sm px-3 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:bg-surface-50"
        >
          ← Назад
        </button>
        <div className="text-center">
          <h1 className="text-sm font-bold text-surface-900">Бинарики</h1>
          <p className="text-xs text-surface-700">Головоломка {puzzleIdx + 1} из {PUZZLES.length}</p>
        </div>
        <button
          onClick={handleReset}
          className="text-sm px-3 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:bg-surface-50"
        >
          Сброс
        </button>
      </header>

      <div className="flex-1 flex items-center justify-center p-4">
        <div className="space-y-4">
          {solved && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-center space-y-2"
            >
              <p className="text-2xl">🎉</p>
              <p className="text-lg font-bold text-emerald-600">Решено!</p>
              <button
                onClick={handleNext}
                className="px-4 py-2 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600"
              >
                Следующая головоломка →
              </button>
            </motion.div>
          )}

          <div
            className="grid gap-1 mx-auto"
            style={{
              gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))`,
              maxWidth: `${puzzle.size * 48}px`,
            }}
          >
            {grid.map((row, r) =>
              row.map((cell, c) => {
                const isFixed = puzzle.initial[r][c] !== null;
                return (
                  <button
                    key={`${r}-${c}`}
                    onClick={() => handleCellClick(r, c)}
                    className={`w-12 h-12 rounded-lg border-2 flex items-center justify-center text-lg font-bold transition-all ${
                      cell === 0
                        ? "bg-blue-100 border-blue-300 text-blue-700"
                        : cell === 1
                          ? "bg-rose-100 border-rose-300 text-rose-700"
                          : "bg-white border-surface-200 hover:border-brand-400"
                    } ${isFixed ? "opacity-60 cursor-default" : "cursor-pointer"}`}
                  >
                    {cell !== null ? cell : ""}
                  </button>
                );
              }),
            )}
          </div>

          <div className="text-center space-y-1">
            <p className="text-xs text-surface-700">
              Нажимай на клетку: пусто → 0 → 1 → пусто
            </p>
            <p className="text-xs text-surface-500">
              Правила: не больше двух одинаковых подряд, строки и столбцы уникальны
            </p>
            {bestTime && (
              <p className="text-xs text-emerald-600 font-semibold">
                Лучшее время: {bestTime}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
