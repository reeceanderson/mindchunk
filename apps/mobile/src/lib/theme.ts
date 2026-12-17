export const C = {
  bg: "#07080c",
  surface: "#11141c",
  surface2: "#161a24",
  border: "#222736",
  borderSoft: "rgba(255,255,255,0.07)",
  text: "#eceef7",
  text2: "#c9cde0",
  muted: "#9aa1ba",
  faint: "#6b7390",
  accent: "#8b7bff",
  danger: "#fda4af",
};

export const KINDS: Record<string, { label: string; color: string; sf: string; md: string; emoji: string }> = {
  note: { label: "Note", color: "#7dd3fc", sf: "doc.text", md: "description", emoji: "📝" },
  reminder: { label: "Reminder", color: "#fbbf24", sf: "bell", md: "notifications", emoji: "⏰" },
  event: { label: "Event", color: "#2dd4bf", sf: "calendar", md: "event", emoji: "📅" },
  task: { label: "Task", color: "#34d399", sf: "checkmark.circle", md: "task_alt", emoji: "✅" },
  list: { label: "List", color: "#a78bfa", sf: "checklist", md: "checklist", emoji: "📋" },
  link: { label: "Link", color: "#f472b6", sf: "link", md: "link", emoji: "🔗" },
  idea: { label: "Idea", color: "#fb923c", sf: "lightbulb", md: "lightbulb", emoji: "💡" },
};
export const KIND_ORDER = ["note", "reminder", "event", "task", "list", "link", "idea"];
export const kindOf = (k: string) => KINDS[k] ?? KINDS.note;

export function tagColor(tag: string, alpha = 1) {
  let h = 0;
  for (const c of tag) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsla(${h}, 70%, 72%, ${alpha})`;
}

export function relativeTime(iso: string, now = Date.now()) {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const units: [string, number][] = [
    ["day", 86_400_000],
    ["hour", 3_600_000],
    ["minute", 60_000],
  ];
  for (const [unit, ms] of units) {
    if (abs >= ms) {
      const n = Math.round(abs / ms);
      const label = `${n} ${unit}${n === 1 ? "" : "s"}`;
      return diff >= 0 ? `in ${label}` : `${label} ago`;
    }
  }
  return diff >= 0 ? "now" : "just now";
}

export function formatWhen(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

const timeOf = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** "Fri 18 Dec · 7:00 PM – 9:00 PM", or "Fri 18 Dec · all day". */
export function formatSpan(c: { due_at: string | null; ends_at: string | null; all_day: boolean }) {
  if (!c.due_at) return "";
  const start = new Date(c.due_at);
  const day = start.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  if (c.all_day) return `${day} · all day`;
  return `${day} · ${timeOf(start)}${c.ends_at ? ` – ${timeOf(new Date(c.ends_at))}` : ""}`;
}

export function domainOf(url: string) {
  const m = url.match(/^https?:\/\/(?:www\.)?([^/]+)/i);
  return m ? m[1] : url;
}
