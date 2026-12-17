import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CloseIcon } from './Icons';
import { computeTourAnchor, TOUR_STEPS, type TourPlacement } from './tourSteps';

export type TourMode = 'welcome' | 'step';

export interface TourProps {
  mode: TourMode | null;
  stepIndex: number;
  onStart: () => void;
  onStepChange: (nextStep: number) => void;
  onClose: () => void;
}

/**
 * First-time welcome card and 6-step guided tour with dialog semantics,
 * focus trap, Escape closing, focus restoration, and centered fallback for off-screen targets.
 */
export function Tour({ mode, stepIndex, onStart, onStepChange, onClose }: TourProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const wasOpenRef = useRef(false);
  const [placement, setPlacement] = useState<TourPlacement>({ centered: true, left: 16, top: 80 });

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const clampedIndex = Math.max(0, Math.min(TOUR_STEPS.length - 1, stepIndex));
  const step = TOUR_STEPS[clampedIndex]!;
  const totalSteps = TOUR_STEPS.length;

  const measureAnchor = useCallback(() => {
    if (typeof window === 'undefined' || mode !== 'step') {
      setPlacement({ centered: true, left: 16, top: 80 });
      return;
    }
    const target = document.querySelector<HTMLElement>(step.targetSelector);
    const rect = target ? target.getBoundingClientRect() : null;
    setPlacement(
      computeTourAnchor(
        rect
          ? {
              left: rect.left,
              top: rect.top,
              right: rect.right,
              bottom: rect.bottom,
              width: rect.width,
              height: rect.height,
            }
          : null,
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [mode, step.targetSelector]);

  useEffect(() => {
    measureAnchor();
    if (typeof window === 'undefined' || mode !== 'step') return;
    window.addEventListener('resize', measureAnchor);
    window.addEventListener('scroll', measureAnchor, true);
    return () => {
      window.removeEventListener('resize', measureAnchor);
      window.removeEventListener('scroll', measureAnchor, true);
    };
  }, [measureAnchor, mode]);

  useEffect(() => {
    if (mode !== null) {
      if (!wasOpenRef.current) {
        previousFocusRef.current = document.activeElement as HTMLElement | null;
        wasOpenRef.current = true;
      }
      if (dialogRef.current && !dialogRef.current.contains(document.activeElement)) {
        const firstBtn = dialogRef.current.querySelector<HTMLElement>(
          'button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        (firstBtn ?? dialogRef.current).focus();
      }
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    }
  }, [mode, clampedIndex]);

  useEffect(() => {
    if (mode === null) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onCloseRef.current();
        return;
      }
      if (ev.key !== 'Tab' || !dialogRef.current) return;
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled])'),
      );
      if (focusables.length === 0) return;
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (!dialogRef.current.contains(document.activeElement)) {
        ev.preventDefault();
        (ev.shiftKey ? last : first).focus();
      } else if (ev.shiftKey && document.activeElement === first) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && document.activeElement === last) {
        ev.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode]);

  if (mode === null) return null;

  const isCentered = mode === 'welcome' || placement.centered;

  return (
    <div className="tour-layer">
      <div className="tour-backdrop" onClick={onClose} />
      {mode === 'step' && !isCentered && placement.spotlight && (
        <div
          className="tour-spot"
          aria-hidden="true"
          style={{
            left: `${Math.max(4, placement.spotlight.left - 4)}px`,
            top: `${Math.max(4, placement.spotlight.top - 4)}px`,
            width: `${placement.spotlight.width + 8}px`,
            height: `${placement.spotlight.height + 8}px`,
          }}
        />
      )}
      <div
        ref={dialogRef}
        className={`tour-card${isCentered ? ' centered' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={isCentered ? undefined : { left: `${placement.left}px`, top: `${placement.top}px` }}
      >
        <div className="tour-hd">
          <div>
            {mode === 'step' && (
              <div className="tour-count">
                {clampedIndex + 1} / {totalSteps}
              </div>
            )}
            <h3 id={titleId}>{mode === 'welcome' ? 'Welcome to RosterPilot' : step.title}</h3>
          </div>
          <button type="button" className="btn sm ghost" aria-label="Close tour" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        <p className="tour-body">
          {mode === 'welcome'
            ? 'Take a quick 6-step walkthrough of the roster grid, coverage matrix, inline edits, issue tiers, change simulation, and configuration.'
            : step.body}
        </p>
        <div className="tour-ft">
          <button type="button" className="btn sm ghost" onClick={onClose}>
            Skip
          </button>
          <div className="tour-nav">
            {mode === 'welcome' ? (
              <button type="button" className="btn sm pri" onClick={onStart}>
                Start tour
              </button>
            ) : (
              <>
                {clampedIndex > 0 && (
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => onStepChange(clampedIndex - 1)}
                  >
                    Back
                  </button>
                )}
                {clampedIndex < totalSteps - 1 ? (
                  <button
                    type="button"
                    className="btn sm pri"
                    onClick={() => onStepChange(clampedIndex + 1)}
                  >
                    Next
                  </button>
                ) : (
                  <button type="button" className="btn sm pri" onClick={onClose}>
                    Done
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
