import { useEffect, useRef, type ReactNode } from 'react';

interface PopoverProps {
  x: number;
  y: number;
  label?: string;
  onClose: () => void;
  children: ReactNode;
}

export function Popover({ x, y, label = 'Actions', onClose, children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    const onDocClick = (ev: MouseEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    const id = window.setTimeout(() => document.addEventListener('click', onDocClick), 0);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onDocClick);
    };
  }, [onClose]);

  const maxLeft = typeof window !== 'undefined' ? Math.max(8, window.innerWidth - 320) : x;
  const maxTop = typeof window !== 'undefined' ? Math.max(8, window.innerHeight - 360) : y;
  const left = Math.max(8, Math.min(x, maxLeft));
  const top = Math.max(8, Math.min(y + 8, maxTop));

  return (
    <div ref={ref} className="pop" role="dialog" aria-label={label} style={{ left, top }}>
      {children}
    </div>
  );
}
