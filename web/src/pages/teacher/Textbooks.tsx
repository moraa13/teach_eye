import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  lessonApi,
  parsedBooksApi,
  uploadApi,
  type ParsedAsset,
  type ParsedBook,
  type ParsedBookSummary,
  type ParsedLesson,
  type ParsedLessonBlock,
  type ParsedLessonSummary,
  type ParsedManifest,
} from "../../api";
import TeacherLayout from "../../components/TeacherLayout";
import { NODE_GAP_Y, NODE_START_X, NODE_START_Y } from "../../components/lesson/sceneLayout";
import { useSessionStore } from "../../stores/session";

type DraftItem = {
  key: string;
  bookTitle: string;
  lessonTitle: string;
  pageLabel: string;
  block: ParsedLessonBlock;
};

type BoardNode = {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, unknown>;
};

function statValue(stats: Record<string, unknown>, key: string) {
  const value = stats[key];
  return typeof value === "number" ? value : 0;
}

function lessonWorkCount(lesson: ParsedLessonSummary) {
  return lesson.taskCount ?? lesson.questionCount ?? 0;
}

function pageLabel(range?: number[]) {
  if (!range || range.length === 0) return "";
  if (range.length === 1) return `стр. ${range[0]}`;
  return `стр. ${range[0]}-${range[range.length - 1]}`;
}

function lessonLabel(lesson: ParsedLessonSummary) {
  return lesson.section || pageLabel(lesson.pageRange) || lesson.id;
}

function lessonTitle(lesson: ParsedLesson | null, fallback?: ParsedLessonSummary | null) {
  return lesson?.lesson?.title || fallback?.section || pageLabel(fallback?.pageRange) || "Фрагмент";
}

function blockText(block: ParsedLessonBlock) {
  return block.prompt || block.text || block.content || block.title || "";
}

function shortText(value: string, max = 520) {
  return value.length > max ? `${value.slice(0, max).trim()}...` : value;
}

function stringifyItem(item: unknown) {
  if (item == null) return "";
  if (typeof item === "string" || typeof item === "number") return String(item);
  if (typeof item === "object") {
    const obj = item as Record<string, unknown>;
    const pieces = [obj.title, obj.term, obj.definition, obj.question, obj.text, obj.prompt]
      .filter((piece): piece is string => typeof piece === "string" && piece.trim().length > 0);
    return pieces.length > 0 ? pieces.join(" - ") : JSON.stringify(item);
  }
  return String(item);
}

function blockAssets(block: ParsedLessonBlock) {
  const assets = [...(block.assets ?? [])];
  if (block.asset) assets.push(block.asset);
  return assets.filter((asset) => Boolean(asset.path));
}

function draftKey(lesson: ParsedLesson, block: ParsedLessonBlock) {
  return `${lesson.id}:${block.id}`;
}

function buildBlockText(block: ParsedLessonBlock) {
  const pieces = [
    block.title,
    block.number ? `№ ${block.number}` : "",
    blockText(block),
    ...(block.items ?? []).map(stringifyItem),
    ...(block.subitems ?? []).map(stringifyItem),
  ]
    .filter((piece): piece is string => typeof piece === "string" && piece.trim().length > 0)
    .map((piece) => piece.trim());
  return pieces.join("\n\n");
}

function gradeFromBookTitle(title: string) {
  return title.match(/(\d+)\s*класс/i)?.[1] ?? "";
}

function lessonTitleFromDraft(items: DraftItem[]) {
  const first = items[0];
  if (!first) return "Черновик урока из учебника";
  return `${first.lessonTitle} — черновик`;
}

function buildSceneFromDraftItem(item: DraftItem, index: number, assetUrls: Map<string, string>) {
  const nodes: BoardNode[] = [];
  const heading = [item.lessonTitle, item.pageLabel].filter(Boolean).join(" · ");
  let y = NODE_START_Y;

  nodes.push({
    id: `${item.key}:heading`,
    type: "text",
    position: { x: NODE_START_X, y },
    data: {
      kind: "text",
      text: heading || item.bookTitle,
      variant: "heading",
      style: "plain",
      fontSize: "lg",
      size: { w: 680 },
    },
  });
  y += NODE_GAP_Y;

  const text = buildBlockText(item.block);
  if (text) {
    nodes.push({
      id: `${item.key}:text`,
      type: "text",
      position: { x: NODE_START_X, y },
      data: {
        kind: "text",
        text,
        variant: "paragraph",
        style: item.block.needsTeacherReview ? "warning" : "info",
        fontSize: "md",
        size: { w: 640 },
      },
    });
    y += NODE_GAP_Y;
  }

  blockAssets(item.block).slice(0, 4).forEach((asset, assetIndex) => {
    const url = assetUrls.get(asset.path);
    if (!url) return;
    nodes.push({
      id: `${item.key}:asset-${assetIndex}`,
      type: "image",
      position: { x: text ? 760 : NODE_START_X, y: NODE_START_Y + assetIndex * NODE_GAP_Y },
      data: {
        kind: "image",
        url,
        alt: item.lessonTitle,
        caption: asset.kind || "Фрагмент учебника",
        size: { w: 420 },
      },
    });
  });

  return {
    title: heading || item.lessonTitle || `Фрагмент ${index + 1}`,
    scene_type: "board",
    order_index: index,
    layout: { board: { nodes, edges: [] } },
    notes_text: shortText(text, 1000),
    widgets: [],
  };
}

function buildLessonPayload(items: DraftItem[], assetUrls: Map<string, string>) {
  const title = lessonTitleFromDraft(items);
  const first = items[0];
  return {
    title,
    grade_band: first ? gradeFromBookTitle(first.bookTitle) : "",
    topic: first?.lessonTitle ?? "Учебник",
    level: "intro",
    summary: `Черновик собран из ${items.length} фрагм. учебника`,
    tags: ["textbook", "parsed", "draft"],
    status: "draft",
    is_template: true,
    scenes: items.map((item, index) => buildSceneFromDraftItem(item, index, assetUrls)),
  };
}

async function uploadParsedAsset(asset: ParsedAsset, token?: string) {
  const response = await fetch(parsedBooksApi.assetUrl(asset.path), {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) throw new Error(`Не удалось открыть изображение: ${asset.path}`);
  const blob = await response.blob();
  const uploaded = await uploadApi.image(blob);
  return uploaded.url;
}

function AuthAssetImage({ asset, className, label }: { asset: ParsedAsset; className?: string; label: string }) {
  const token = useSessionStore((state) => state.auth?.token);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setSrc(null);
    setFailed(false);

    fetch(parsedBooksApi.assetUrl(asset.path), {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        if (active) setSrc(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [asset.path, token]);

  if (failed) {
    return (
      <div className={`flex min-h-24 items-center justify-center rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 text-sm text-rose-100 ${className ?? ""}`}>
        Изображение недоступно
      </div>
    );
  }

  if (!src) {
    return (
      <div className={`flex min-h-24 animate-pulse items-center justify-center rounded-lg border border-surface-200 bg-surface-100/40 px-3 text-sm text-surface-700 ${className ?? ""}`}>
        Загрузка
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={label}
      className={`rounded-lg border border-white/10 bg-white/5 object-contain shadow-card ${className ?? ""}`}
    />
  );
}

function StatPill({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-surface-200 bg-surface-50 px-3 py-2">
      <div className="text-[11px] font-medium uppercase tracking-wide text-surface-700">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums text-surface-900">{value}</div>
    </div>
  );
}

function BookButton({
  book,
  active,
  onClick,
}: {
  book: ParsedBookSummary;
  active: boolean;
  onClick: () => void;
}) {
  const taskCount = statValue(book.stats, "detectedTaskCount") || statValue(book.stats, "lessonCount");
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-lg border px-3 py-3 text-left transition ${
        active
          ? "border-brand-300 bg-brand-500/20 text-surface-900 shadow-glow"
          : "border-surface-200 bg-surface-50 text-surface-700 hover:border-brand-300/70 hover:text-surface-900"
      }`}
    >
      <div className="line-clamp-2 text-sm font-semibold leading-5">{book.title}</div>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-surface-700">
        <span className="rounded bg-surface-100 px-1.5 py-0.5 tabular-nums">{book.pages} стр.</span>
        <span className="rounded bg-surface-100 px-1.5 py-0.5 tabular-nums">{taskCount} блоков</span>
      </div>
    </button>
  );
}

function BlockCard({
  block,
  selected,
  onToggle,
}: {
  block: ParsedLessonBlock;
  selected: boolean;
  onToggle: () => void;
}) {
  const assets = blockAssets(block);
  const text = blockText(block);
  const items = block.items ?? [];

  return (
    <article className="rounded-lg border border-surface-200 bg-surface-50 p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-surface-100 px-2 py-0.5 text-xs font-semibold text-surface-900">
              {block.type}
            </span>
            {block.interaction && (
              <span className="rounded bg-brand-500/15 px-2 py-0.5 text-xs text-brand-300">
                {block.interaction}
              </span>
            )}
            {block.needsTeacherReview && (
              <span className="rounded bg-amber-500/15 px-2 py-0.5 text-xs text-amber-200">
                проверка
              </span>
            )}
          </div>
          {block.title && <h3 className="mt-3 text-base font-semibold text-surface-900">{block.title}</h3>}
        </div>
        <button
          type="button"
          onClick={onToggle}
          className={`shrink-0 rounded-lg px-3 py-2 text-sm font-semibold ${
            selected
              ? "bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30"
              : "bg-brand-500 text-white hover:bg-brand-300"
          }`}
        >
          {selected ? "Выбрано" : "+ В черновик"}
        </button>
      </div>

      {text && (
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-surface-900">
          {shortText(text)}
        </p>
      )}

      {items.length > 0 && (
        <div className="mt-3 grid gap-2">
          {items.slice(0, 8).map((item, index) => (
            <div key={`${block.id}-item-${index}`} className="rounded-lg bg-surface-100 px-3 py-2 text-sm text-surface-900">
              {stringifyItem(item)}
            </div>
          ))}
        </div>
      )}

      {assets.length > 0 && (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {assets.map((asset) => (
            <AuthAssetImage
              key={asset.id ?? asset.path}
              asset={asset}
              label={block.title || block.id}
              className="max-h-64 w-full"
            />
          ))}
        </div>
      )}
    </article>
  );
}

export default function Textbooks() {
  const navigate = useNavigate();
  const token = useSessionStore((state) => state.auth?.token);
  const [manifest, setManifest] = useState<ParsedManifest | null>(null);
  const [book, setBook] = useState<ParsedBook | null>(null);
  const [lesson, setLesson] = useState<ParsedLesson | null>(null);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [selectedLessonPath, setSelectedLessonPath] = useState<string | null>(null);
  const [lessonFilter, setLessonFilter] = useState("");
  const [draftItems, setDraftItems] = useState<DraftItem[]>([]);
  const [draftReady, setDraftReady] = useState(false);
  const [assembling, setAssembling] = useState(false);
  const [assembleError, setAssembleError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    parsedBooksApi.manifest()
      .then((data) => {
        if (!active) return;
        setManifest(data);
        setSelectedBookId((current) => current ?? data.books[0]?.id ?? null);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedBookId) return;
    let active = true;
    setBook(null);
    setLesson(null);
    setSelectedLessonPath(null);
    parsedBooksApi.book(selectedBookId)
      .then((data) => {
        if (!active) return;
        setBook(data);
        const firstUseful = data.lessons.find((item) => lessonWorkCount(item) > 0) ?? data.lessons[0];
        setSelectedLessonPath(firstUseful?.path ?? null);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [selectedBookId]);

  useEffect(() => {
    if (!selectedLessonPath) return;
    let active = true;
    setLesson(null);
    parsedBooksApi.lesson(selectedLessonPath)
      .then((data) => {
        if (active) setLesson(data);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [selectedLessonPath]);

  const filteredLessons = useMemo(() => {
    if (!book) return [];
    const query = lessonFilter.trim().toLowerCase();
    if (!query) return book.lessons;
    return book.lessons.filter((item) => {
      const haystack = `${lessonLabel(item)} ${item.id} ${pageLabel(item.pageRange)}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [book, lessonFilter]);

  const selectedSummary = useMemo(
    () => book?.lessons.find((item) => item.path === selectedLessonPath) ?? null,
    [book, selectedLessonPath],
  );

  const pageAsset = lesson?.assets?.find((asset) => asset.kind === "page_image") ?? lesson?.assets?.[0] ?? null;
  const totalBooks = manifest?.books.length ?? 0;
  const totalPages = manifest?.books.reduce((sum, item) => sum + item.pages, 0) ?? 0;
  const totalWork = manifest?.books.reduce(
    (sum, item) => sum + (statValue(item.stats, "detectedTaskCount") || statValue(item.stats, "lessonCount")),
    0,
  ) ?? 0;

  useEffect(() => {
    setDraftReady(false);
    setAssembleError("");
  }, [draftItems]);

  function toggleBlock(block: ParsedLessonBlock) {
    if (!lesson || !book) return;
    const key = draftKey(lesson, block);
    setDraftItems((items) => {
      if (items.some((item) => item.key === key)) return items.filter((item) => item.key !== key);
      return [
        ...items,
        {
          key,
          bookTitle: book.title,
          lessonTitle: lessonTitle(lesson, selectedSummary),
          pageLabel: pageLabel(lesson.lesson.pageRange || selectedSummary?.pageRange),
          block,
        },
      ];
    });
  }

  async function assembleDraftLesson() {
    if (draftItems.length === 0) return;
    setAssembling(true);
    setAssembleError("");
    try {
      const assetUrls = new Map<string, string>();
      const uniqueAssets = draftItems
        .flatMap((item) => blockAssets(item.block).slice(0, 4))
        .filter((asset, index, assets) => assets.findIndex((candidate) => candidate.path === asset.path) === index);

      for (const asset of uniqueAssets) {
        assetUrls.set(asset.path, await uploadParsedAsset(asset, token));
      }

      const created = await lessonApi.create(buildLessonPayload(draftItems, assetUrls));
      setDraftReady(true);
      navigate(`/teacher/board?lesson=${created.id}`);
    } catch (error) {
      setAssembleError(error instanceof Error ? error.message : "Не удалось собрать урок");
    } finally {
      setAssembling(false);
    }
  }

  return (
    <TeacherLayout
      title="Учебники"
      actions={
        <button
          type="button"
          onClick={() => setDraftItems([])}
          disabled={draftItems.length === 0}
          className="rounded-lg bg-surface-100 px-3 py-2 text-sm font-semibold text-surface-900 hover:bg-surface-200 disabled:opacity-40"
        >
          Очистить
        </button>
      }
    >
      <div className="grid h-full min-h-0 grid-cols-[280px_280px_minmax(420px,1fr)_320px] overflow-hidden">
        <aside className="flex min-h-0 flex-col border-r border-surface-200 bg-surface-0">
          <div className="grid grid-cols-3 gap-2 border-b border-surface-200 p-3">
            <StatPill label="книг" value={totalBooks} />
            <StatPill label="стр." value={totalPages} />
            <StatPill label="блоков" value={totalWork} />
          </div>
          <div className="flex-1 space-y-2 overflow-auto p-3">
            {loading && <div className="rounded-lg bg-surface-50 p-3 text-sm text-surface-700">Загрузка</div>}
            {error && <div className="rounded-lg bg-rose-500/10 p-3 text-sm text-rose-100">{error}</div>}
            {manifest?.books.map((item) => (
              <BookButton
                key={item.id}
                book={item}
                active={item.id === selectedBookId}
                onClick={() => setSelectedBookId(item.id)}
              />
            ))}
          </div>
        </aside>

        <aside className="flex min-h-0 flex-col border-r border-surface-200 bg-surface-0">
          <div className="border-b border-surface-200 p-3">
            <input
              value={lessonFilter}
              onChange={(event) => setLessonFilter(event.target.value)}
              placeholder="Страница или тема"
              className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-brand-300"
            />
          </div>
          <div className="flex-1 overflow-auto p-3">
            <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-surface-700">
              {book ? `${book.lessons.length} фрагментов` : "Фрагменты"}
            </div>
            <div className="space-y-2">
              {filteredLessons.map((item) => {
                const active = item.path === selectedLessonPath;
                return (
                  <button
                    type="button"
                    key={item.path}
                    onClick={() => setSelectedLessonPath(item.path)}
                    className={`w-full rounded-lg border px-3 py-2 text-left ${
                      active
                        ? "border-brand-300 bg-brand-500/20 text-surface-900"
                        : "border-surface-200 bg-surface-50 text-surface-700 hover:border-brand-300/70 hover:text-surface-900"
                    }`}
                  >
                    <div className="truncate text-sm font-semibold">{lessonLabel(item)}</div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-surface-700">
                      <span className="tabular-nums">{pageLabel(item.pageRange)}</span>
                      <span className="tabular-nums">{lessonWorkCount(item)} заданий</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <main className="min-h-0 overflow-auto bg-surface-0">
          <div className="mx-auto max-w-5xl space-y-4 p-5">
            <div className="rounded-lg border border-surface-200 bg-surface-50 p-4 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-wide text-brand-300">
                    {book?.title ?? "Учебник"}
                  </div>
                  <h2 className="mt-1 break-words text-2xl font-bold leading-tight text-surface-900">
                    {lessonTitle(lesson, selectedSummary)}
                  </h2>
                </div>
                <div className="flex gap-2">
                  <StatPill label="блоков" value={lesson?.blocks.length ?? selectedSummary?.blockCount ?? 0} />
                  <StatPill label="заданий" value={selectedSummary ? lessonWorkCount(selectedSummary) : 0} />
                </div>
              </div>
              {lesson?.parserWarnings && lesson.parserWarnings.length > 0 && (
                <div className="mt-4 rounded-lg border border-amber-300/25 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
                  {lesson.parserWarnings[0]}
                </div>
              )}
            </div>

            {pageAsset && (
              <section>
                <AuthAssetImage asset={pageAsset} label="Страница учебника" className="max-h-[720px] w-full" />
              </section>
            )}

            <section className="space-y-3">
              {lesson?.blocks.map((block) => {
                const selected = draftItems.some((item) => item.key === draftKey(lesson, block));
                return (
                  <BlockCard
                    key={block.id}
                    block={block}
                    selected={selected}
                    onToggle={() => toggleBlock(block)}
                  />
                );
              })}
              {!lesson && (
                <div className="rounded-lg border border-surface-200 bg-surface-50 p-5 text-sm text-surface-700">
                  Загрузка
                </div>
              )}
            </section>
          </div>
        </main>

        <aside className="flex min-h-0 flex-col border-l border-surface-200 bg-surface-50">
          <div className="border-b border-surface-200 p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-surface-700">Черновик</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-surface-900">{draftItems.length}</div>
          </div>
          <div className="flex-1 space-y-3 overflow-auto p-4">
            {draftItems.length === 0 && (
              <div className="rounded-lg border border-dashed border-surface-200 p-4 text-sm text-surface-700">
                Пусто
              </div>
            )}
            {draftReady && (
              <div className="rounded-lg border border-emerald-300/30 bg-emerald-500/10 p-3 text-sm text-emerald-100">
                Черновик собран
              </div>
            )}
            {assembleError && (
              <div className="rounded-lg border border-rose-300/30 bg-rose-500/10 p-3 text-sm text-rose-100">
                {assembleError}
              </div>
            )}
            {draftItems.map((item, index) => (
              <article key={item.key} className="rounded-lg border border-surface-200 bg-surface-0 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold tabular-nums text-brand-300">#{index + 1}</div>
                    <h3 className="mt-1 line-clamp-2 text-sm font-semibold text-surface-900">{item.lessonTitle}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDraftItems((items) => items.filter((draft) => draft.key !== item.key))}
                    className="rounded-lg bg-surface-100 px-2 py-1 text-xs font-semibold text-surface-700 hover:text-surface-900"
                  >
                    убрать
                  </button>
                </div>
                <div className="mt-2 text-[11px] text-surface-700">{item.pageLabel || item.bookTitle}</div>
                <p className="mt-2 line-clamp-5 break-words text-sm leading-5 text-surface-900">
                  {shortText(blockText(item.block), 240) || item.block.type}
                </p>
              </article>
            ))}
          </div>
          <div className="border-t border-surface-200 p-4">
            <button
              type="button"
              onClick={assembleDraftLesson}
              disabled={draftItems.length === 0 || assembling}
              className="w-full rounded-lg bg-brand-500 px-4 py-3 text-sm font-bold text-white hover:bg-brand-300 disabled:opacity-40"
            >
              {assembling ? "Сборка..." : "Собрать урок"}
            </button>
          </div>
        </aside>
      </div>
    </TeacherLayout>
  );
}
