import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";

type Node = {
  id: number;
  x: number;
  y: number;
  bridges: number;
};

type Bridge = {
  from: number;
  to: number;
  count: number;
};

type Puzzle = {
  nodes: Node[];
  solution: Bridge[];
};

const PUZZLES: Puzzle[] = [
  {
    nodes: [
      { id: 1, x: 1, y: 1, bridges: 2 },
      { id: 2, x: 3, y: 1, bridges: 1 },
      { id: 3, x: 1, y: 3, bridges: 1 },
      { id: 4, x: 3, y: 3, bridges: 2 },
    ],
    solution: [
      { from: 1, to: 2, count: 1 },
      { from: 1, to: 3, count: 1 },
      { from: 2, to: 4, count: 1 },
      { from: 3, to: 4, count: 1 },
    ],
  },
  {
    nodes: [
      { id: 1, x: 1, y: 1, bridges: 3 },
      { id: 2, x: 3, y: 1, bridges: 2 },
      { id: 3, x: 5, y: 1, bridges: 1 },
      { id: 4, x: 1, y: 3, bridges: 1 },
      { id: 5, x: 3, y: 3, bridges: 2 },
      { id: 6, x: 5, y: 3, bridges: 3 },
    ],
    solution: [
      { from: 1, to: 2, count: 2 },
      { from: 1, to: 4, count: 1 },
      { from: 2, to: 3, count: 1 },
      { from: 2, to: 5, count: 1 },
      { from: 3, to: 6, count: 2 },
      { from: 4, to: 5, count: 1 },
      { from: 5, to: 6, count: 1 },
    ],
  },
];

type Props = {
  onExit: () => void;
};

export default function GraphsGame({ onExit }: Props) {
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [bridges, setBridges] = useState<Bridge[]>([]);
  const [selectedNode, setSelectedNode] = useState<number | null>(null);
  const [startTime, setStartTime] = useState<number>(0);
  const [solved, setSolved] = useState(false);
  const [bestTime, setBestTime] = useState<string | null>(null);

  const puzzle = PUZZLES[puzzleIdx];

  useEffect(() => {
    setBridges([]);
    setSelectedNode(null);
    setStartTime(Date.now());
    setSolved(false);
    const saved = localStorage.getItem(`teacheye-best-graphs`);
    setBestTime(saved);
  }, [puzzleIdx]);

  const checkSolution = useCallback(
    (b: Bridge[]) => {
      if (b.length !== puzzle.solution.length) return false;
      for (const sol of puzzle.solution) {
        const found = b.find(
          (br) =>
            (br.from === sol.from && br.to === sol.to) ||
            (br.from === sol.to && br.to === sol.from),
        );
        if (!found || found.count !== sol.count) return false;
      }
      return true;
    },
    [puzzle],
  );

  const handleNodeClick = (nodeId: number) => {
    if (solved) return;

    if (selectedNode === null) {
      setSelectedNode(nodeId);
    } else if (selectedNode === nodeId) {
      setSelectedNode(null);
    } else {
      const from = Math.min(selectedNode, nodeId);
      const to = Math.max(selectedNode, nodeId);

      const existing = bridges.find((b) => b.from === from && b.to === to);
      const newBridges = bridges.filter((b) => !(b.from === from && b.to === to));

      if (existing) {
        if (existing.count < 2) {
          newBridges.push({ from, to, count: existing.count + 1 });
        }
      } else {
        newBridges.push({ from, to, count: 1 });
      }

      setBridges(newBridges);
      setSelectedNode(null);

      if (checkSolution(newBridges)) {
        setSolved(true);
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        const timeStr = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
        const prev = localStorage.getItem(`teacheye-best-graphs`);
        if (!prev || elapsed < parseInt(prev)) {
          localStorage.setItem(`teacheye-best-graphs`, String(elapsed));
          setBestTime(timeStr);
        }
      }
    }
  };

  const handleReset = () => {
    setBridges([]);
    setSelectedNode(null);
    setStartTime(Date.now());
    setSolved(false);
  };

  const handleNext = () => {
    setPuzzleIdx((puzzleIdx + 1) % PUZZLES.length);
  };

  const getNodeBridges = (nodeId: number) => {
    return bridges.reduce((sum, b) => {
      if (b.from === nodeId || b.to === nodeId) return sum + b.count;
      return sum;
    }, 0);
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
          <h1 className="text-sm font-bold text-surface-900">Мосты</h1>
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

          <div className="relative w-80 h-80 bg-white rounded-2xl border-2 border-surface-200">
            <svg className="absolute inset-0 w-full h-full">
              {bridges.map((b, i) => {
                const fromNode = puzzle.nodes.find((n) => n.id === b.from)!;
                const toNode = puzzle.nodes.find((n) => n.id === b.to)!;
                const x1 = (fromNode.x / 6) * 100;
                const y1 = (fromNode.y / 4) * 100;
                const x2 = (toNode.x / 6) * 100;
                const y2 = (toNode.y / 4) * 100;
                return (
                  <line
                    key={i}
                    x1={`${x1}%`}
                    y1={`${y1}%`}
                    x2={`${x2}%`}
                    y2={`${y2}%`}
                    stroke="#3b82f6"
                    strokeWidth={b.count === 2 ? 4 : 2}
                    opacity={0.6}
                  />
                );
              })}
            </svg>

            {puzzle.nodes.map((node) => {
              const currentBridges = getNodeBridges(node.id);
              const isComplete = currentBridges === node.bridges;
              const isSelected = selectedNode === node.id;
              return (
                <button
                  key={node.id}
                  onClick={() => handleNodeClick(node.id)}
                  className={`absolute w-12 h-12 rounded-full border-2 flex items-center justify-center text-sm font-bold transition-all ${
                    isComplete
                      ? "bg-emerald-100 border-emerald-400 text-emerald-700"
                      : isSelected
                        ? "bg-brand-500/25 border-brand-400 text-brand-700 scale-110"
                        : "bg-white border-surface-300 text-surface-700 hover:border-brand-400"
                  }`}
                  style={{
                    left: `${(node.x / 6) * 100 - 6}%`,
                    top: `${(node.y / 4) * 100 - 6}%`,
                  }}
                >
                  {node.bridges}
                </button>
              );
            })}
          </div>

          <div className="text-center space-y-1">
            <p className="text-xs text-surface-700">
              Нажми на два узла, чтобы соединить их мостом (максимум 2)
            </p>
            <p className="text-xs text-surface-500">
              Число в узле = количество мостов, все узлы должны быть связаны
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
