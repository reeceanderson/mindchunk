import { Bell, CalendarDays, CheckCircle2, FileText, Lightbulb, Link2, ListChecks, type LucideIcon } from "lucide-react";

export type KindMeta = { label: string; plural: string; color: string; icon: LucideIcon };

export const KIND_META: Record<string, KindMeta> = {
  note: { label: "Note", plural: "Notes", color: "#a9d6f5", icon: FileText },
  reminder: { label: "Reminder", plural: "Reminders", color: "#f3d79a", icon: Bell },
  event: { label: "Event", plural: "Events", color: "#a3e0d5", icon: CalendarDays },
  task: { label: "Task", plural: "Tasks", color: "#b5e3b4", icon: CheckCircle2 },
  list: { label: "List", plural: "Lists", color: "#cbbcf4", icon: ListChecks },
  link: { label: "Link", plural: "Links", color: "#f2b8d3", icon: Link2 },
  idea: { label: "Idea", plural: "Ideas", color: "#f6c3a0", icon: Lightbulb },
};

export const KIND_ORDER = ["note", "reminder", "event", "task", "list", "link", "idea"];

export const kindMeta = (kind: string) => KIND_META[kind] ?? KIND_META.note;

/** A stable pastel for each group name: one of twelve evenly spaced hues, all equally light. */
export function tagColor(tag: string, alpha = 1) {
  let h = 3;
  for (const c of tag) h = Math.imul(h ^ c.charCodeAt(0), 1000003) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return `oklch(0.85 0.085 ${(h % 12) * 30} / ${alpha})`;
}

export function relativeTime(iso: string, now = Date.now()) {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400_000],
    ["hour", 3_600_000],
    ["minute", 60_000],
  ];
  for (const [unit, ms] of units) if (abs >= ms) return rtf.format(Math.round(diff / ms), unit);
  return diff >= 0 ? "now" : "just now";
}

export function formatWhen(iso: string) {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  });
}

export function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
