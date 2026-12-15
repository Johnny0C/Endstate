// Small line icons for the Layers panel. Plain interface marks, not APP-6 symbols.
import type { ReactNode } from 'react';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export const EyeIcon = ({ open }: { open: boolean }) => (
  <Icon>
    <path d="M1 7c1.6-2.7 3.6-4 6-4s4.4 1.3 6 4c-1.6 2.7-3.6 4-6 4S2.6 9.7 1 7z" />
    <circle cx="7" cy="7" r="1.7" />
    {!open && <path d="M2 12 12 2" />}
  </Icon>
);

export const LockIcon = ({ closed }: { closed: boolean }) => (
  <Icon>
    <rect x="3" y="6.5" width="8" height="5.5" rx="1" />
    <path d={closed ? 'M4.8 6.5V4.5a2.2 2.2 0 0 1 4.4 0v2' : 'M4.8 6.5V3.8a2.2 2.2 0 0 1 4.3-.7'} />
  </Icon>
);

export const ChevronIcon = ({ open }: { open: boolean }) => (
  <Icon>
    <path d={open ? 'M3.5 5.5 7 9l3.5-3.5' : 'M5.5 3.5 9 7l-3.5 3.5'} />
  </Icon>
);

export const FolderIcon = () => (
  <Icon>
    <path d="M1.5 11V3.5h3.8L6.5 5h6v6z" />
  </Icon>
);
