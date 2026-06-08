import { useEffect, useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import { motion } from "framer-motion";

const HIGHLIGHT_READ_RE = /==([^=]+)==/g;
const HIGHLIGHT_WRITE_RE = /\+\+([^+]+)\+\+/g;

type RichTextProps = {
  text: string;
  className?: string;
};

export default function RichText({ text, className = "" }: RichTextProps) {
  return (
    <div className={`rich-text prose prose-sm max-w-none ${className}`}>
      <ReactMarkdown
        components={{
          p: ({ children, ...props }) => <p {...props}>{children}</p>,
          h1: ({ children, ...props }) => <h1 className="text-xl font-bold text-surface-900" {...props}>{children}</h1>,
          h2: ({ children, ...props }) => <h2 className="text-lg font-bold text-surface-900" {...props}>{children}</h2>,
          h3: ({ children, ...props }) => <h3 className="text-base font-semibold text-surface-900" {...props}>{children}</h3>,
          ul: ({ children, ...props }) => <ul className="list-disc pl-5 space-y-1" {...props}>{children}</ul>,
          ol: ({ children, ...props }) => <ol className="list-decimal pl-5 space-y-1" {...props}>{children}</ol>,
          li: ({ children, ...props }) => <li className="text-surface-700" {...props}>{children}</li>,
          code: ({ children, ...props }) => (
            <code className="bg-surface-100 text-surface-800 rounded px-1 py-0.5 text-xs font-mono" {...props}>{children}</code>
          ),
          pre: ({ children, ...props }) => (
            <pre className="bg-surface-100 rounded-lg p-3 overflow-x-auto text-xs font-mono" {...props}>{children}</pre>
          ),
          strong: ({ children, ...props }) => <strong className="font-bold text-surface-900" {...props}>{children}</strong>,
          em: ({ children, ...props }) => <em className="italic" {...props}>{children}</em>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

function renderWithMarkers(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const combined = text
    .replace(HIGHLIGHT_READ_RE, "\x00READ:$1\x00")
    .replace(HIGHLIGHT_WRITE_RE, "\x00WRITE:$1\x00");

  const segments = combined.split("\x00");
  segments.forEach((seg, i) => {
    if (seg.startsWith("READ:")) {
      parts.push(
        <mark key={i} className="bg-amber-200 text-amber-900 rounded px-0.5">
          {seg.slice(5)}
        </mark>,
      );
    } else if (seg.startsWith("WRITE:")) {
      parts.push(
        <mark key={i} className="bg-emerald-200 text-emerald-900 rounded px-0.5">
          {seg.slice(6)}
        </mark>,
      );
    } else if (seg) {
      parts.push(seg);
    }
  });
  return parts;
}

export function RichTextInline({ text, className = "" }: RichTextProps) {
  return (
    <span className={`text-sm text-surface-700 leading-snug ${className}`}>
      {renderWithMarkers(text)}
    </span>
  );
}

type RevealTextProps = {
  text: string;
  delayMs?: number;
  className?: string;
};

export function RevealText({ text, delayMs = 2000, className = "" }: RevealTextProps) {
  const segments = text.split("..").map((s) => s.trim()).filter(Boolean);
  const [visibleCount, setVisibleCount] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !startedRef.current) {
          startedRef.current = true;
          setVisibleCount(1);
        }
      },
      { threshold: 0.3 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (visibleCount === 0 || visibleCount >= segments.length) return;
    const timer = setTimeout(() => {
      setVisibleCount((c) => Math.min(c + 1, segments.length));
    }, delayMs);
    return () => clearTimeout(timer);
  }, [visibleCount, segments.length, delayMs]);

  return (
    <div ref={containerRef} className={`space-y-1 ${className}`}>
      {segments.map((seg, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 8 }}
          animate={i < visibleCount ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          className="text-sm text-surface-700 leading-snug"
        >
          {renderWithMarkers(seg)}
        </motion.div>
      ))}
    </div>
  );
}
