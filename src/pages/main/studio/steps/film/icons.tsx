import type { ReactNode } from "react";

interface Props {
  className?: string;
}

function Icon({ className, children }: Props & { children: ReactNode }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const PlayGlyph = ({ className }: Props) => (
  <Icon className={className}>
    <path d="M7 5v14l12-7z" fill="currentColor" />
  </Icon>
);

export const PauseGlyph = ({ className }: Props) => (
  <Icon className={className}>
    <path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" />
  </Icon>
);

export const BackGlyph = ({ className }: Props) => (
  <Icon className={className}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
  </Icon>
);

export const ForwardGlyph = ({ className }: Props) => (
  <Icon className={className}>
    <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
    <path d="M21 3v5h-5" />
  </Icon>
);

export const VolumeGlyph = ({ className }: Props) => (
  <Icon className={className}>
    <path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
  </Icon>
);

export const MutedGlyph = ({ className }: Props) => (
  <Icon className={className}>
    <path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" />
    <path d="m16 9 5 6M21 9l-5 6" />
  </Icon>
);

export const CaptionsGlyph = ({ className }: Props) => (
  <Icon className={className}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M10 10a2.5 2.5 0 1 0 0 4M17 10a2.5 2.5 0 1 0 0 4" />
  </Icon>
);

export const PipGlyph = ({ className }: Props) => (
  <Icon className={className}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M12 12h6v4h-6z" fill="currentColor" />
  </Icon>
);

export const FullscreenGlyph = ({ className }: Props) => (
  <Icon className={className}>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
  </Icon>
);

export const ExitFullscreenGlyph = ({ className }: Props) => (
  <Icon className={className}>
    <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />
  </Icon>
);
