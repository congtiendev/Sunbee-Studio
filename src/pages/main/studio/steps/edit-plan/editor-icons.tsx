import type { IconProps } from "@/icons";

/** Icons only the editor uses: small stroke icons, 16px, `currentColor`. */
function base(props: IconProps, children: React.ReactNode, fill = false) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill={fill ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={fill ? 0 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export const PlayGlyph = (p: IconProps) =>
  base(
    p,
    <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z" />,
    true,
  );
export const PauseGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <rect x="6" y="4" width="4.5" height="16" rx="1" />
      <rect x="13.5" y="4" width="4.5" height="16" rx="1" />
    </>,
    true,
  );
export const SkipStartGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <path d="M6 5v14" />
      <path d="M19 5.5v13a.8.8 0 0 1-1.25.66l-9-6.5a.8.8 0 0 1 0-1.32l9-6.5A.8.8 0 0 1 19 5.5z" />
    </>,
  );
export const SkipEndGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <path d="M18 5v14" />
      <path d="M5 5.5v13a.8.8 0 0 0 1.25.66l9-6.5a.8.8 0 0 0 0-1.32l-9-6.5A.8.8 0 0 0 5 5.5z" />
    </>,
  );
export const UndoGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </>,
  );
export const RedoGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </>,
  );
export const TrashGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="m6 6 1 14h10l1-14" />
      <path d="M10 10v6M14 10v6" />
    </>,
  );
export const PlusGlyph = (p: IconProps) =>
  base(p, <path d="M12 5v14M5 12h14" />);
export const MinusGlyph = (p: IconProps) => base(p, <path d="M5 12h14" />);
export const SearchGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4-4" />
    </>,
  );
export const RefreshGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" />
      <path d="M20 20v-4h-4" />
    </>,
  );
export const SoundGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <path d="M11 5 6 9H3v6h3l5 4V5z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.5 5.5a9 9 0 0 1 0 13" />
    </>,
  );
export const MusicGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <path d="M9 18V6l11-2v12" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </>,
  );
export const ImageGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="1.8" />
      <path d="m21 16-5-5-8 8" />
    </>,
  );
export const TextGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <path d="M5 6V4h14v2" />
      <path d="M12 4v16" />
      <path d="M9 20h6" />
    </>,
  );
export const MicGlyph = (p: IconProps) =>
  base(
    p,
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v3" />
    </>,
  );
export const SparkGlyph = (p: IconProps) =>
  base(
    p,
    <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />,
  );
