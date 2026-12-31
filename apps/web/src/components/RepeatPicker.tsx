"use client";

import { Repeat as RepeatIcon } from "lucide-react";
import { REPEATS, REPEAT_LABEL, type Repeat } from "@/lib/repeat";
import type { Chunk } from "./useChunks";

/** The next 9:00 local, for a repeat chosen on a capture with no time yet. */
function nextNine() {
  const d = new Date();
  d.setHours(9, 0, 0, 0);
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return d;
}

/** What to save when the repeat is changed; a capture with no time gets one. */
export function repeatPatch(chunk: Chunk, repeat: Repeat | null): Partial<Chunk> {
  if (repeat && !chunk.due_at) return { repeat, due_at: nextNine().toISOString(), all_day: false };
  return { repeat };
}

/** "every Monday", "every month on the 31st"… */
export function repeatText(chunk: Pick<Chunk, "repeat" | "repeat_from" | "due_at">) {
  if (!chunk.repeat) return null;
  const d = new Date(chunk.repeat_from ?? chunk.due_at ?? Date.now());
  if (chunk.repeat === "daily") return "every day";
  if (chunk.repeat === "weekly") return `every ${d.toLocaleDateString(undefined, { weekday: "long" })}`;
  if (chunk.repeat === "monthly") return `every month on the ${ordinal(d.getDate())}`;
  return `every year on ${d.toLocaleDateString(undefined, { day: "numeric", month: "long" })}`;
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** Never / Daily / Weekly / Monthly / Yearly. */
export default function RepeatPicker({ value, onChange, phone = false }: { value: Repeat | null; onChange: (r: Repeat | null) => void; phone?: boolean }) {
  const options: (Repeat | null)[] = [null, ...REPEATS];
  return (
    <div role="radiogroup" aria-label="Repeat" className="flex items-center gap-1">
      <RepeatIcon className={`mr-1 size-3.5 shrink-0 ${value ? "text-accent" : "text-ink-400"}`} aria-hidden />
      {options.map((r) => {
        const on = value === r;
        return (
          <button
            key={r ?? "never"}
            role="radio"
            aria-checked={on}
            onClick={() => !on && onChange(r)}
            className={`flex-1 rounded-lg px-1.5 transition ${phone ? "h-9 text-[13px]" : "h-7 text-xs"} ${
              on ? "bg-accent/20 font-medium text-ink-100" : "text-ink-400 hover:bg-ink-100/[0.05] hover:text-ink-100"
            }`}
          >
            {r ? REPEAT_LABEL[r] : "Never"}
          </button>
        );
      })}
    </div>
  );
}
