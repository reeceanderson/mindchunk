"use client";

import { ExternalLink, Images, Link2 } from "lucide-react";
import type { Chunk } from "./useChunks";
import { imageUrl } from "./images";
import { domainOf } from "./kinds";

/** "example.com/some/page", without the scheme, "www." or a trailing slash. */
function address(url: string) {
  try {
    const u = new URL(url);
    const path = decodeURI(u.pathname + u.search).replace(/\/$/, "");
    return u.hostname.replace(/^www\./, "") + path;
  } catch {
    return url;
  }
}

/**
 * The link as a block inside the card: its picture on top (when the page has one),
 * then the page title and where it goes. Opens in a new tab without opening the card.
 */
export default function LinkPreview({ chunk, size = "md" }: { chunk: Pick<Chunk, "url" | "link_title" | "link_image" | "title">; size?: "sm" | "md" | "lg" }) {
  if (!chunk.url) return null;
  // When the card is already titled after the page, name the site instead of repeating it.
  const same = (a: string | null, b: string | null) => Boolean(a && b) && a!.trim().toLowerCase().startsWith(b!.trim().toLowerCase().slice(0, 60));
  const main = chunk.link_title && !same(chunk.link_title, chunk.title) ? chunk.link_title : domainOf(chunk.url);
  return (
    <a
      href={chunk.url}
      target="_blank"
      rel="noreferrer noopener"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      title={chunk.url}
      className="group/link block overflow-hidden rounded-xl border border-ink-100/[0.08] bg-ink-900/60 text-left transition hover:border-ink-100/20 hover:bg-ink-900"
    >
      {chunk.link_image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={chunk.link_image} alt="" loading="lazy" className="aspect-[1.9] w-full bg-ink-800 object-cover" />
      )}
      <span className={`flex items-center gap-2.5 ${size === "sm" ? "p-2.5" : "p-3"}`}>
        {!chunk.link_image && (
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-k-link/10 text-k-link">
            <Link2 className="size-4" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className={`line-clamp-2 font-medium leading-snug text-ink-100 ${size === "lg" ? "text-[15px]" : size === "sm" ? "text-[13px]" : "text-sm"}`}>{main}</span>
          <span className="mt-1 flex items-center gap-1.5 text-xs text-ink-400">
            <Link2 className="size-3 shrink-0 text-k-link" />
            <span className="truncate">{address(chunk.url)}</span>
            <ExternalLink className="ml-auto size-3 shrink-0 opacity-50 transition group-hover/link:opacity-100" />
          </span>
        </span>
      </span>
    </a>
  );
}

/**
 * A capture's uploaded pictures inside the card: the first one with rounded corners,
 * a count when there are more, and (with `onView`) a strip of the rest to tap through.
 */
export function CardPictures({ images, onView, strip = false }: { images: string[]; onView?: (i: number) => void; strip?: boolean }) {
  if (!images.length) return null;
  const first = (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={imageUrl(images[0])} alt="" loading="lazy" className="aspect-[1.6] max-h-80 w-full rounded-xl border border-ink-100/[0.08] bg-ink-800 object-cover" />
  );
  return (
    <div>
      <div className="relative">
        {onView ? (
          <button type="button" onClick={() => onView(0)} className="block w-full overflow-hidden rounded-xl transition hover:brightness-110" aria-label="View picture">
            {first}
          </button>
        ) : (
          first
        )}
        {images.length > 1 && !strip && (
          <span className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-1 rounded-none bg-black/60 px-2 py-0.5 text-[11px] text-white backdrop-blur">
            <Images className="size-3" />
            {images.length}
          </span>
        )}
      </div>
      {strip && images.length > 1 && (
        <div className="scroll-thin mt-1.5 flex gap-1.5 overflow-x-auto pb-0.5">
          {images.slice(1).map((id, i) => (
            <button key={id} type="button" onClick={() => onView?.(i + 1)} className="shrink-0 overflow-hidden rounded-lg border border-ink-100/10 transition hover:brightness-110" aria-label={`View picture ${i + 2}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl(id)} alt="" loading="lazy" className="size-12 bg-ink-800 object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
