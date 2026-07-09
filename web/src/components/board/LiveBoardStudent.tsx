import { useCallback, useEffect, useRef, useState } from "react";
import { boardApi } from "../../api";
import BoardCanvas from "./BoardCanvas";
import { type BoardState, applyEvents } from "./strokeModel";

type Props = {
  runId: number;
  active: boolean;
  page: number;
};

export default function LiveBoardStudent({ runId, active, page }: Props) {
  const [boardState] = useState<BoardState>(() => new Map());
  const lastSeqRef = useRef(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchBoard = useCallback(async () => {
    if (document.hidden) return;
    try {
      const res = await boardApi.get(runId, lastSeqRef.current);
      if (res.events.length > 0) {
        applyEvents(boardState, res.events);
        lastSeqRef.current = res.last_seq;
      }
    } catch { /* ignore */ }
  }, [runId, boardState]);

  useEffect(() => {
    if (!active) return;
    const delay = Math.floor(Math.random() * 1000);
    const startTimeout = setTimeout(() => {
      fetchBoard();
      pollRef.current = setInterval(fetchBoard, 1000);
    }, delay);
    return () => {
      clearTimeout(startTimeout);
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [active, fetchBoard]);

  useEffect(() => {
    if (!active) {
      lastSeqRef.current = 0;
      boardState.clear();
    }
  }, [active, boardState]);

  if (!active) return null;

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col">
      <div className="bg-brand-500 text-white px-4 py-2 flex items-center gap-2 shrink-0">
        <span className="text-sm font-semibold">Доска учителя</span>
        <span className="text-xs text-brand-200">Стр. {page + 1}</span>
      </div>
      <div className="flex-1 overflow-hidden">
        <BoardCanvas state={boardState} page={page} mode="view" />
      </div>
    </div>
  );
}