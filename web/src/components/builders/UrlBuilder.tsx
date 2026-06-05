import { useState } from "react";
import type { TemplateSlot } from "../../api";

/**
 * Splits a URL into ОГЭ-style fragments, keeping atoms intact (http never becomes ht/tp):
 *   http://txt.net/gov.org → [http, ://, txt, .net, /, gov, .org]
 */
export function splitUrl(url: string): string[] {
  const out: string[] = [];
  let rest = url.trim();
  const m = rest.match(/^([a-zA-Z]+):\/\//);
  if (m) { out.push(m[1]); out.push("://"); rest = rest.slice(m[0].length); }
  rest.split("/").forEach((part, i) => {
    if (i > 0) out.push("/");
    if (!part) return;
    const subs = part.split(".");
    out.push(subs[0]);
    for (let j = 1; j < subs.length; j++) out.push("." + subs[j]);
  });
  return out.filter((f) => f !== "");
}

/** teach_548@yandex.ru → [teach_548, @, yandex, .ru] */
function splitEmail(email: string): string[] {
  const out: string[] = [];
  const [local, domain = ""] = email.trim().split("@");
  if (local) out.push(local);
  out.push("@");
  const subs = domain.split(".");
  if (subs[0]) out.push(subs[0]);
  for (let j = 1; j < subs.length; j++) out.push("." + subs[j]);
  return out.filter(Boolean);
}

/** 192.168.0.255 → [192., 168., 0., 255] */
function splitIp(ip: string): string[] {
  const parts = ip.trim().split(".").filter(Boolean);
  return parts.map((p, i) => (i < parts.length - 1 ? p + "." : p));
}

/** Auto-detects URL / email / IP and splits accordingly. */
export function smartSplit(s: string): string[] {
  const v = s.trim();
  if (v.includes("@")) return splitEmail(v);
  if (/^[\d.]+$/.test(v)) return splitIp(v);
  return splitUrl(v);
}

function listOf(value: string): string[] {
  return value.replace(/;/g, ",").split(",").map((s) => s.trim()).filter(Boolean);
}

type Props = { slot: TemplateSlot; value: string; slotValues: Record<string, string>; onChange: (v: string) => void };

/** №7 builder: paste a full URL, press «разбить» — it splits into correctly-ordered fragments. */
export default function UrlBuilder({ value, onChange }: Props) {
  const fragments = listOf(value);
  const [url, setUrl] = useState(fragments.join("") || "http://txt.net/gov.org");

  function split() {
    const frags = splitUrl(url);
    if (frags.length) onChange(frags.join(", "));
  }

  const cell = "text-sm border border-surface-200 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:border-brand-400 text-surface-900";

  return (
    <div className="space-y-2 rounded-xl border border-surface-200 p-3 bg-surface-50/50">
      <div className="flex items-center gap-2">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && split()}
          placeholder="http://txt.net/gov.org"
          className={`${cell} flex-1 font-mono`}
        />
        <button onClick={split} className="px-3 py-1.5 rounded-lg bg-brand-500 text-white text-xs font-medium hover:bg-brand-600 whitespace-nowrap">
          Разбить
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {fragments.map((f, i) => (
          <span key={i} className="text-xs bg-white border border-surface-200 rounded-lg px-2 py-1 font-mono">{f}</span>
        ))}
        {fragments.length === 0 && <span className="text-xs text-surface-400">Введи ссылку и нажми «Разбить»</span>}
      </div>
    </div>
  );
}
