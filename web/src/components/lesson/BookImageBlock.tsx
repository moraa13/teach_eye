import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

/**
 * Унифицированный рендер картинки из учебника: белая подложка, тонкая рамка, подпись курсивом
 * под изображением, lightbox по клику. Используется и в StudentSession, и в превью у учителя,
 * чтобы стиль не разъезжался между местами рендера.
 */
type Props = {
  url: string;
  caption?: string;
  /** Если не указано — растягивается на ширину контейнера. */
  width?: number;
  /** Атрибут alt; если пусто — попробует упасть на caption. */
  alt?: string;
  /** В режиме «read-only превью у учителя» зум по клику не нужен — отключаем lightbox. */
  zoomable?: boolean;
};

export default function BookImageBlock({ url, caption, width, alt, zoomable = true }: Props) {
  const [zoomed, setZoomed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  // Lightbox: Esc закрывает; блокируем прокрутку фона пока открыт.
  useEffect(() => {
    if (!zoomed) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setZoomed(false); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [zoomed]);

  return (
    <>
      <figure
        style={{ width: width ?? undefined }}
        className="group rounded-xl border border-surface-200 bg-white shadow-sm overflow-hidden"
      >
        <button
          type="button"
          disabled={!zoomable || failed}
          onClick={() => zoomable && !failed && setZoomed(true)}
          className="block w-full bg-surface-50/60 p-2 disabled:cursor-default"
          title={zoomable && !failed ? "Открыть в увеличенном виде" : undefined}
        >
          {failed ? (
            <div className="w-full aspect-[4/3] flex items-center justify-center text-xs text-rose-500 bg-rose-50 rounded">
              Не удалось загрузить картинку
            </div>
          ) : (
            <img
              src={url}
              alt={alt ?? caption ?? ""}
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(true)}
              loading="lazy"
              className={`w-full h-auto object-contain rounded transition-opacity ${
                loaded ? "opacity-100" : "opacity-0"
              } ${zoomable ? "group-hover:scale-[1.01]" : ""} transition-transform`}
              draggable={false}
            />
          )}
        </button>
        {caption && (
          <figcaption className="px-3 py-2 text-xs italic text-surface-600 border-t border-surface-100 bg-white">
            {caption}
          </figcaption>
        )}
      </figure>

      <AnimatePresence>
        {zoomed && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6 cursor-zoom-out"
            onClick={() => setZoomed(false)}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="max-w-[92vw] max-h-[88vh] flex flex-col items-center gap-3"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={url}
                alt={alt ?? caption ?? ""}
                className="max-w-full max-h-[80vh] object-contain rounded-lg shadow-2xl bg-white"
                draggable={false}
              />
              {caption && (
                <p className="text-sm italic text-white/80 max-w-[80ch] text-center">{caption}</p>
              )}
              <button
                onClick={() => setZoomed(false)}
                className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/30 text-white text-lg"
                title="Закрыть (Esc)"
              >
                ✕
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
