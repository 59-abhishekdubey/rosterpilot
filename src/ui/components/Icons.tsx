import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

export function CloseIcon(props: IconProps) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5" />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M2.2 6.4L4.8 9L9.8 3.2" />
    </svg>
  );
}

export function StarIcon(props: IconProps) {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      {...props}
    >
      <path d="M8 1.4l2 4.1 4.5.6-3.25 3.15.77 4.45L8 11.6l-4.02 2.1.77-4.45L1.5 6.1l4.5-.6L8 1.4z" />
    </svg>
  );
}

export function LockDotIcon(props: IconProps) {
  return (
    <svg width="8" height="8" viewBox="0 0 8 8" fill="var(--fg)" aria-hidden="true" {...props}>
      <circle cx="4" cy="4" r="3" />
    </svg>
  );
}

export function HelpIcon(props: IconProps) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="8" cy="8" r="6.5" />
      <path d="M6.3 6.2a1.8 1.8 0 0 1 3.4.7c0 1.1-1.7 1.4-1.7 2.4" />
      <circle cx="8" cy="11.6" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}
