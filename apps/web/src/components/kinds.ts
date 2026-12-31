import { Bell, CalendarDays, CheckCircle2, FileText, Lightbulb, Link2, ListChecks, type LucideIcon } from "lucide-react";

export type KindMeta = { label: string; plural: string; color: string; icon: LucideIcon };

export const KIND_META: Record<string, KindMeta> = {
  note: { label: "Note", plural: "Notes", color: "#f4f4f1", icon: FileText },
  reminder: { label: "Reminder", plural: "Reminders", color: "#ff4a4d", icon: Bell },
  event: { label: "Event", plural: "Events", color: "#f4f4f1", icon: CalendarDays },
  task: { label: "Task", plural: "Tasks", color: "#f4f4f1", icon: CheckCircle2 },
  list: { label: "List", plural: "Lists", color: "#f4f4f1", icon: ListChecks },
  link: { label: "Link", plural: "Links", color: "#f4f4f1", icon: Link2 },
  idea: { label: "Idea", plural: "Ideas", color: "#f4f4f1", icon: Lightbulb },
};

export const KIND_ORDER = ["note", "reminder", "event", "task", "list", "link", "idea"];

export const kindMeta = (kind: string) => KIND_META[kind] ?? KIND_META.note;

/** Groups are told apart by name and by where they sit, not by colour: ink, at the given strength. */
export function tagColor(_tag: string, alpha = 1) {
  return `rgb(244 244 241 / ${alpha})`;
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
