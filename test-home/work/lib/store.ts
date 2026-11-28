
export type Phase = "loading" | "browsing" | "folding" | "reading" | "unfolding" | "switching";
export type Hover = "none" | "open" | "side";

export type State = {
  phase: Phase;
  /** entry nearest the slider centre */
  index: number;
  /** entry shown in the journal view */
  reading: number;
  about: boolean;
  lightbox: boolean;
  webgl: boolean;
  error: string | null;
  reduced: boolean;
  /** the boat has touched the water: reveal the entry text */
  landed: boolean;
  hover: Hover;
};

/** the entry centred when the page opens */
export const START_INDEX = 2;

let state: State = {
  phase: "loading",
  index: START_INDEX,
  reading: START_INDEX,
  about: false,
  lightbox: false,
  webgl: true,
  error: null,
  reduced: typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  landed: false,
  hover: "none",
};
const subs = new Set<() => void>();

/** Tiny external store: UI-level state only, never per-frame values. */
export const store = {
  get: () => state,
  set(patch: Partial<State>) {
    const keys = Object.keys(patch) as (keyof State)[];
    if (!keys.some((k) => state[k] !== patch[k])) return;
    state = { ...state, ...patch };
    subs.forEach((f) => f());
  },
  subscribe(f: () => void) {
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  },
};
