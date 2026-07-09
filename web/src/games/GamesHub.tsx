import { useState } from "react";
import { motion } from "framer-motion";
import { GAMES } from "./registry";

type GamesHubProps = {
  unlocked: boolean;
};

export default function GamesHub({ unlocked }: GamesHubProps) {
  const [activeGame, setActiveGame] = useState<string | null>(null);

  const ActiveGame = activeGame
    ? GAMES.find((g) => g.id === activeGame)?.component ?? null
    : null;

  if (ActiveGame) {
    return <ActiveGame onExit={() => setActiveGame(null)} />;
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-surface-900">Мини-игры</h2>
        <p className="text-sm text-surface-700">Логические головоломки на тему информатики</p>
      </div>

      {!unlocked && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800">
          <p className="font-semibold mb-1">Игры заблокированы</p>
          <p>Игры открываются после завершения урока. Заверши текущую сессию, чтобы поиграть.</p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {GAMES.map((game) => {
          const bestTime = unlocked
            ? localStorage.getItem(`teacheye-best-${game.id}`)
            : null;

          return (
            <motion.button
              key={game.id}
              whileHover={unlocked ? { scale: 1.02 } : {}}
              whileTap={unlocked ? { scale: 0.98 } : {}}
              onClick={() => unlocked && setActiveGame(game.id)}
              disabled={!unlocked}
              className={`text-left rounded-2xl border-2 p-4 transition-all ${
                unlocked
                  ? "border-surface-200 bg-white hover:border-brand-400 hover:shadow-md cursor-pointer"
                  : "border-surface-200 bg-surface-50 opacity-50 cursor-not-allowed"
              }`}
            >
              <div className="flex items-start justify-between mb-2">
                <span className="text-xs font-semibold text-brand-600 bg-brand-500/15 rounded px-2 py-0.5">
                  {game.theme}
                </span>
                {!unlocked && <span className="text-lg"></span>}
              </div>
              <h3 className="text-base font-bold text-surface-900 mb-1">{game.title}</h3>
              <p className="text-xs text-surface-700 leading-snug">{game.description}</p>
              {bestTime && (
                <p className="text-xs text-emerald-600 font-semibold mt-2">
                  Лучшее время: {bestTime}
                </p>
              )}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
