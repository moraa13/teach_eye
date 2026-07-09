import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useStarStore } from "../stores/star";

/**
 * Global flying-star overlay. Renders exactly once at the app root.
 * Driven by useStarStore — any widget's useGrade() call can trigger it.
 * The student has ~3 s to click the star for a +0.05 bonus.
 */
export default function FlyingStar() {
  const { taskId, claimed, claim, dismiss } = useStarStore();
  const [flash, setFlash] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const visible = taskId !== null && !claimed;

  useEffect(() => {
    if (visible) {
      setFlash(false);
      timerRef.current = setTimeout(() => dismiss(), 3200);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [visible, taskId]);   // eslint-disable-line react-hooks/exhaustive-deps

  function handleClick() {
    if (!visible) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    setFlash(true);
    claim();
  }

  return (
    <AnimatePresence>
      {visible && (
        <motion.button
          key={`star-${taskId}`}
          initial={{ opacity: 0, scale: 0.4, y: 60 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.4, y: -40 }}
          transition={{ type: "spring", stiffness: 260, damping: 20 }}
          onClick={handleClick}
          className="fixed bottom-24 right-8 z-50 flex flex-col items-center gap-1 cursor-pointer select-none"
          aria-label="Поймать звёздочку +0.05"
        >
          <motion.span
            className="text-5xl drop-shadow-lg"
            animate={{ rotate: [0, 15, -15, 10, -10, 0], scale: [1, 1.15, 1] }}
            transition={{ repeat: Infinity, duration: 1.4 }}
          >
            ⭐
          </motion.span>
          <span className="text-xs font-bold text-amber-600 bg-amber-50 rounded-full px-2 py-0.5 shadow">
            +0.05
          </span>
        </motion.button>
      )}

      {flash && (
        <motion.div
          key="star-flash"
          initial={{ opacity: 1, scale: 0.8, y: 0 }}
          animate={{ opacity: 0, scale: 1.4, y: -60 }}
          transition={{ duration: 0.7 }}
          className="fixed bottom-24 right-8 z-50 pointer-events-none text-3xl font-bold text-amber-500"
        >
          ✨ +0.05
        </motion.div>
      )}
    </AnimatePresence>
  );
}
