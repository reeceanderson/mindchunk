/** How things settle: one curve at two speeds, neither of which bounces. */

/** Panels, cards and the map. */
export const MOVE = { type: "spring", stiffness: 340, damping: 37 } as const;
/** Menus, chips and small controls. */
export const SNAP = { type: "spring", stiffness: 560, damping: 48 } as const;
