/** Small line icons of the mock editor (16×16, `currentColor`): toolbar, track headers, library tabs. */
type IconProps = { size?: number; className?: string };

const Svg = ({ size = 14, className, children }: IconProps & { children: React.ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    {children}
  </svg>
);

export const UndoIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 4L2 7l3 3" />
    <path d="M2.5 7H10a3.5 3.5 0 010 7H8" />
  </Svg>
);
export const RedoIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M11 4l3 3-3 3" />
    <path d="M13.5 7H6a3.5 3.5 0 000 7h2" />
  </Svg>
);
export const SplitIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 1.5v13" />
    <path d="M3 4.5h3.5v7H3zM9.5 4.5H13v7H9.5z" />
  </Svg>
);
export const TrashIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4" />
  </Svg>
);
export const MagnetIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 2.5v5a5 5 0 0010 0v-5h-3v5a2 2 0 01-4 0v-5z" />
  </Svg>
);
export const ZoomIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.5 10.5L14 14M5 7h4M7 5v4" />
  </Svg>
);
export const EyeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" />
    <circle cx="8" cy="8" r="2" />
  </Svg>
);
export const LockIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="7" width="9" height="7" rx="1.5" />
    <path d="M5.5 7V5a2.5 2.5 0 015 0v2" />
  </Svg>
);
export const SpeakerIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 6h2.5L8.5 3v10L5 10H2.5z" />
    <path d="M11 5.5a3.5 3.5 0 010 5M12.8 3.8a6 6 0 010 8.4" />
  </Svg>
);
export const MediaIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2" y="3" width="12" height="10" rx="1.5" />
    <path d="M2.5 11l3.5-3.5 3 3 2-2 2.5 2.5" />
    <circle cx="10.5" cy="6" r="1" />
  </Svg>
);
export const AudioIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 12.5V3.5l7-1.5v9" />
    <circle cx="4.5" cy="12.5" r="1.7" />
    <circle cx="11.5" cy="11" r="1.7" />
  </Svg>
);
export const TextIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 3.5h10M8 3.5v9.5M6 13h4" />
  </Svg>
);
export const StickerIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M13.5 8.5V3a.5.5 0 00-.5-.5H3a.5.5 0 00-.5.5v10a.5.5 0 00.5.5h5.5z" />
    <path d="M8.5 13.5v-3a2 2 0 012-2h3" />
  </Svg>
);
export const EffectsIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 1.5l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" />
  </Svg>
);
export const TransitionIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="1.5" y="4" width="6" height="8" rx="1" />
    <rect x="8.5" y="4" width="6" height="8" rx="1" />
    <path d="M6 8h4" />
  </Svg>
);
export const PlayIcon = ({ size = 12 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden>
    <path d="M3 1.8v8.4L10 6z" fill="currentColor" />
  </svg>
);
export const ExpandIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
  </Svg>
);
