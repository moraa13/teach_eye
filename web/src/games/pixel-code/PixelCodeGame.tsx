import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";

type Cell = 0 | 1 | null;

type Puzzle = {
  width: number;
  height: number;
  rowHints: number[][];
  colHints: number[][];
  solution: number[][];
};

const PUZZLES: Puzzle[] = [
  {
    width: 5,
    height: 5,
    rowHints: [[2], [4], [5], [4], [2]],
    colHints: [[2], [4], [5], [4], [2]],
    solution: [
      [0, 1, 1, 0, 0],
      [0, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [0, 1, 1, 1, 1],
      [0, 0, 1, 1, 0],
    ],
  },
  {
    width: 5,
    height: 5,
    rowHints: [[1, 1], [5], [3], [5], [1, 1]],
    colHints: [[1, 1], [5], [3], [5], [1, 1]],
    solution: [
      [1, 0, 0, 0, 1],
      [1, 1, 1, 1, 1],
      [0, 1, 1, 1, 0],
      [1, 1, 1, 1, 1],
      [1, 0, 0, 0, 1],
    ],
  },
];

type Props = {
  onExit: () => void;
};

export default function PixelCodeGame({ onExit }: Props) {
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [grid, setGrid] = useState<Cell[][]>([]);
  const [startTime, setStartTime] = useState<number>(0);
  const [solved, setSolved] = useState(false);
  const [bestTime, setBestTime] = useState<string | null>(null);

  const puzzle = PUZZLES[puzzleIdx];

  useEffect(() => {
    setGrid(Array.from({ length: puzzle.height }, () => Array(puzzle.width).fill(null)));
    setStartTime(Date.now());
    setSolved(false);
    const saved = localStorage.getItem(`teacheye-best-pixel-code`);
    setBestTime(saved);
  }, [puzzleIdx]);

  const checkSolution = useCallback(
    (g: Cell[][]) => {
      for (let r = 0; r < puzzle.height; r++) {
        for (let c = 0; c < puzzle.width; c++) {
          if ((g[r][c] ?? 0) !== puzzle.solution[r][c]) return false;
        }
      }
      return true;
    },
    [puzzle],
  );

  const handleCellClick = (r: number, c: number) => {
    if (solved) return;
    const newGrid = grid.map((row) => [...row]);
    const current = newGrid[r][c];
    newGrid[r][c] = current === null ? 1 : current === 1 ? 0 : null;
    setGrid(newGrid);

    if (checkSolution(newGrid)) {
      setSolved(true);
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      const timeStr = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
      const prev = localStorage.getItem(`teacheye-best-pixel-code`);
      if (!prev || elapsed < parseInt(prev)) {
        localStorage.setItem(`teacheye-best-pixel-code`, String(elapsed));
        setBestTime(timeStr);
      }
    }
  };

  const handleReset = () => {
    setGrid(Array.from({ length: puzzle.height }, () => Array(puzzle.width).fill(null)));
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
          <h1 className="text-sm font-bold text-surface-900">Пиксель-код</h1>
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

          <div className="flex gap-4 items-start">
            <div className="space-y-1">
              {puzzle.rowHints.map((hints, r) => (
                <div key={r} className="flex items-center h-12 justify-end gap-1 pr-2">
                  {hints.map((h, i) => (
                    <span key={i} className="text-xs font-bold text-surface-700 w-4 text-right">{h}</span>
                  ))}
                </div>
              ))}
            </div>

            <div>
              <div className="flex gap-1 mb-1">
                {puzzle.colHints.map((hints, c) => (
                  <div key={c} className="w-12 flex flex-col items-center gap-0.5">
                    {hints.map((h, i) => (
                      <span key={i} className="text-xs font-bold text-surface-700">{h}</span>
                    ))}
                  </div>
                ))}
              </div>

              <div
                className="grid gap-1"
                style={{ gridTemplateColumns: `repeat(${puzzle.width}, minmax(0, 1fr))` }}
              >
                {grid.map((row, r) =>
                  row.map((cell, c) => (
                    <button
                      key={`${r}-${c}`}
                      onClick={() => handleCellClick(r, c)}
                      className={`w-12 h-12 rounded border-2 flex items-center justify-center transition-all ${
                        cell === 1
                          ? "bg-surface-900 border-surface-900"
                          : cell === 0
                            ? "bg-white border-surface-300"
                            : "bg-white border-surface-200 hover:border-brand-400"
                      }`}
                    />
                  )),
                )}
              </div>
            </div>
          </div>

          <div className="text-center space-y-1">
            <p className="text-xs text-surface-700">
              Нажимай: пусто → чёрный → белый → пусто
            </p>
            <p className="text-xs text-surface-500">
              Числа показывают количество закрашенных клеток в ряду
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
