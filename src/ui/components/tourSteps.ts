export const TOUR_SEEN_KEY = 'rosterpilot-tour-seen-v1';

export interface TourStep {
  id: string;
  title: string;
  body: string;
  targetSelector: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'grid',
    title: 'Roster grid & status codes',
    body: 'Track monthly schedules by color-coded status codes: W (working), WO (weekly off), PH (holiday off), L (leave), CO (comp-off), and C (backup cover). Dotted cells preserve manual edits across regenerations.',
    targetSelector: '[data-tour="roster-grid"]',
  },
  {
    id: 'views',
    title: '5 views & Coverage',
    body: 'Switch between Company, Pod, Brand, Process, and Employee scopes right above the grid, or open Coverage in the sidebar to inspect daily staffing shortfalls across every brand.',
    targetSelector: '[data-tour="views"]',
  },
  {
    id: 'edit-undo',
    title: 'Inline editing & Undo',
    body: 'Click any cell to override an assignment or mark a leave, or click a day header to inspect gaps. Every change updates validation live and can be reversed with Undo.',
    targetSelector: '[data-tour="undo"]',
  },
  {
    id: 'issues',
    title: 'Issues tiers',
    body: 'RosterPilot prioritizes constraints cleanly: mandatory coverage and overlap issues come before rule limits (off quotas, streaks, max load) and employee preferences, with ranked fix suggestions.',
    targetSelector: '[data-tour="issues"]',
  },
  {
    id: 'changes',
    title: 'Handle changes & backups',
    body: 'Simulate post-generation leaves, comp-offs, or shift swaps, inspect cross-brand impact immediately, and apply same-pod backup cover in one click.',
    targetSelector: '[data-tour="changes"]',
  },
  {
    id: 'configure',
    title: 'Configure & exports',
    body: 'Manage Pods, Brands, Processes, Holidays & Leaves, and Rules in the sidebar without touching code. Export your roster to CSV or print-ready PDF anytime.',
    targetSelector: '[data-tour="exports"]',
  },
];

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Read tour completion flag safely inside try/catch. */
export function readTourSeen(storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(TOUR_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Persist tour completion flag safely inside try/catch. */
export function markTourSeen(storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(TOUR_SEEN_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

export interface AnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface TourPlacement {
  centered: boolean;
  left: number;
  top: number;
  spotlight?: AnchorRect;
}

/**
 * Anchor a tour popover near a visible on-screen target on desktop viewports,
 * falling back to centered placement if the target is missing, off-screen, or mobile (< 640px).
 */
export function computeTourAnchor(
  rect: AnchorRect | null,
  viewport: { width: number; height: number },
): TourPlacement {
  const cardWidth = Math.min(340, Math.max(240, viewport.width - 24));
  const cardHeight = 220;

  const isOffScreen =
    !rect ||
    viewport.width < 640 ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    rect.left < 0 ||
    rect.top < 0 ||
    rect.right > viewport.width ||
    rect.bottom <= 8 ||
    rect.top >= viewport.height - 24;

  if (isOffScreen || !rect) {
    return {
      centered: true,
      left: Math.round((viewport.width - cardWidth) / 2),
      top: Math.round(Math.max(16, (viewport.height - cardHeight) / 2)),
    };
  }

  const gap = 12;
  const maxLeft = Math.max(12, viewport.width - cardWidth - 12);
  const maxTop = Math.max(12, viewport.height - cardHeight - 12);

  let left = Math.min(maxLeft, Math.max(12, rect.left));
  let top = rect.bottom + gap;

  if (top + cardHeight > viewport.height - 12) {
    const aboveTop = rect.top - cardHeight - gap;
    if (aboveTop >= 12) {
      top = aboveTop;
    } else if (rect.right + gap + cardWidth <= viewport.width - 12) {
      left = rect.right + gap;
      top = Math.min(maxTop, Math.max(12, rect.top));
    } else {
      top = Math.min(maxTop, Math.max(12, rect.top + gap));
    }
  }

  return {
    centered: false,
    left: Math.round(left),
    top: Math.round(Math.min(maxTop, Math.max(12, top))),
    spotlight: rect,
  };
}
