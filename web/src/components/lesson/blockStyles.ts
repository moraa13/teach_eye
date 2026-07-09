export type BlockStyle = "plain" | "info" | "warning" | "success";
export type BlockFontSize = "sm" | "md" | "lg";

export function blockStyleClasses(style?: BlockStyle, fontSize?: BlockFontSize): string {
  const parts: string[] = [];

  switch (style) {
    case "info":
      parts.push("bg-sky-50 border-sky-200 text-sky-900");
      break;
    case "warning":
      parts.push("bg-amber-50 border-amber-200 text-amber-900");
      break;
    case "success":
      parts.push("bg-emerald-50 border-emerald-200 text-emerald-900");
      break;
    default:
      parts.push("bg-white border-surface-200 text-surface-900");
      break;
  }

  switch (fontSize) {
    case "sm":
      parts.push("text-xs");
      break;
    case "lg":
      parts.push("text-lg");
      break;
    default:
      parts.push("text-sm");
      break;
  }

  return parts.join(" ");
}

export function blockWidth(size?: { w?: number; h?: number }, fallback = 400): number {
  return size?.w ?? fallback;
}
