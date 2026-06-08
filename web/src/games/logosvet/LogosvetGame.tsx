import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";

type Cell = "empty" | "wall" | "light" | "lit";

type Puzzle = {
  size: number;
  walls: [number, number][];
  solution: [number, number][];
};

const PUZZLES: Puzzle[] = [
  {
    size: 5,
    walls: [[0, 2], [2, 0], [2, 4], [4, 2]],
    solution: [[0, 0], [1, 3], [3, 1], [4, 4]],
  },
  {
    size: 5,
    walls: [[0, 0], [0, 4], [2, 2], [4, 0], [4, 4]],
    solution: [[0, 2], [1, 1], [1, 3], [3, 1], [3, 3]],
  },
];

type Props = {
  onExit: () => void;
};

export default function LogosvetGame({ onExit }: Props) {
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [lights, setLights] = useState<[number, number][]>([]);
  const [startTime, setStartTime] = useState<number>(0);
  const [solved, setSolved] = useState(false);
  const [bestTime, setBestTime] = useState<string | null>(null);

  const puzzle = PUZZLES[puzzleIdx];

  useEffect(() => {
    setLights([]);
    setStartTime(Date.now());
    setSolved(false);
    const saved = localStorage.getItem(`teacheye-best-logosvet`);
    setBestTime(saved);
  }, [puzzleIdx]);

  const isWall = (r: number, c: number) =>
    puzzle.walls.some(([wr, wc]) => wr === r && wc === c);

  const isLit = (r: number, c: number, currentLights: [number, number][]) => {
    for (const [lr, lc] of currentLights) {
      if (lr === r || lc === c) {
        let blocked = false;
        if (lr === r) {
          const minC = Math.min(lc, c);
          const maxC = Math.max(lc, c);
          for (let cc = minC + 1; cc < maxC; cc++) {
            if (isWall(lr, cc)) { blocked = true; break; }
          }
        } else {
          const minR = Math.min(lr, r);
          const maxR = Math.max(lr, r);
          for (let rr = minR + 1; rr < maxR; rr++) {
            if (isWall(rr, lc)) { blocked = true; break; }
          }
        }
        if (!blocked) return true;
      }
    }
    return false;
  };

  const lightsConflict = (currentLights: [number, number][]) => {
    for (let i = 0; i < currentLights.length; i++) {
      for (let j = i + 1; j < currentLights.length; j++) {
        const [r1, c1] = currentLights[i];
        const [r2, c2] = currentLights[j];
        if (r1 === r2 || c1 === c2) {
          let blocked = false;
          if (r1 === r2) {
            const minC = Math.min(c1, c2);
            const maxC = Math.max(c1, c2);
            for (let cc = minC + 1; cc < maxC; cc++) {
              if (isWall(r1, cc)) { blocked = true; break; }
            }
          } else {
            const minR = Math.min(r1, r2);
            const maxR = Math.max(r1, r2);
            for (let rr = minR + 1; rr < maxR; rr++) {
              if (isWall(rr, c1)) { blocked = true; break; }
            }
          }
          if (!blocked) return true;
        }
      }
    }
    return false;
  };

  const checkSolution = useCallback(
    (currentLights: [number, number][]) => {
      if (currentLights.length !== puzzle.solution.length) return false;
      for (const [sr, sc] of puzzle.solution) {
        if (!currentLights.some(([r, c]) => r === sr && c === sc)) return false;
      }
      for (let r = 0; r < puzzle.size; r++) {
        for (let c = 0; c < puzzle.size; c++) {
          if (!isWall(r, c) && !isLit(r, c, currentLights)) return false;
        }
      }
      return !lightsConflict(currentLights);
    },
    [puzzle],
  );

  const handleCellClick = (r: number, c: number) => {
    if (isWall(r, c) || solved) return;

    const hasLight = lights.some(([lr, lc]) => lr === r && lc === c);
    let newLights: [number, number][];

    if (hasLight) {
      newLights = lights.filter(([lr, lc]) => !(lr === r && lc === c));
    } else {
      newLights = [...lights, [r, c]];
      if (lightsConflict(newLights)) {
        newLights = lights;
      }
    }

    setLights(newLights);

    if (checkSolution(newLights)) {
      setSolved(true);
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      const timeStr = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
      const prev = localStorage.getItem(`teacheye-best-logosvet`);
      if (!prev || elapsed < parseInt(prev)) {
        localStorage.setItem(`teacheye-best-logosvet`, String(elapsed));
        setBestTime(timeStr);
      }
    }
  };

  const handleReset = () => {
    setLights([]);
    setStartTime(Date.now());
    setSolved(false);
  };

  const handleNext = () => {
    setPuzzleIdx((puzzleIdx + 1) % PUZZLES.length);
  };

  const getCellState = (r: number, c: number): Cell => {
    if (isWall(r, c)) return "wall";
    if (lights.some(([lr, lc]) => lr === r && lc === c)) return "light";
    if (isLit(r, c, lights)) return "lit";
    return "empty";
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
          <h1 className="text-sm font-bold text-surface-900">Логосвет</h1>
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
            {Array.from({ length: puzzle.size }, (_, r) =>
              Array.from({ length: puzzle.size }, (_, c) => {
                const state = getCellState(r, c);
                return (
                  <button
                    key={`${r}-${c}`}
                    onClick={() => handleCellClick(r, c)}
                    className={`w-12 h-12 rounded flex items-center justify-center transition-all ${
                      state === "wall"
                        ? "bg-surface-900"
                        : state === "light"
                          ? "bg-amber-300 border-2 border-amber-400"
                          : state === "lit"
                            ? "bg-amber-100 border border-amber-200"
                            : "bg-white border border-surface-200 hover:border-brand-400"
                    }`}
                  >
                    {state === "light" && <span className="text-lg">💡</span>}
                  </button>
                );
              }),
            )}
          </div>

          <div className="text-center space-y-1">
            <p className="text-xs text-surface-700">
              Нажми на клетку, чтобы поставить лампу
            </p>
            <p className="text-xs text-surface-500">
              Лампы светят по горизонтали и вертикали, но не через стены. Все клетки должны быть освещены.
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
