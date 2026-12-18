export const VIEWS = ["map", "feed", "calendar"] as const;
export type View = (typeof VIEWS)[number];

/** Remembers the last view between visits. Not secret, so the browser may read and write it. */
export const VIEW_COOKIE = "mc_view";

export function saveView(view: View) {
  document.cookie = `${VIEW_COOKIE}=${view}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}
