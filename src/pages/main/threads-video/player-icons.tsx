import type { SVGProps } from "react";

/** The glyphs of the glass video player, drawn like iOS's own (filled, rounded). */
type Props = SVGProps<SVGSVGElement>;

const base = (props: Props) => ({
  viewBox: "0 0 24 24",
  fill: "currentColor",
  "aria-hidden": true,
  ...props,
});

export const GlassPlayIcon = (props: Props) => (
  <svg {...base(props)}>
    <path d="M7.5 4.9c0-1.2 1.3-1.9 2.3-1.3l10.1 6.1c1 .6 1 2 0 2.6L9.8 18.4c-1 .6-2.3-.1-2.3-1.3V4.9Z" />
  </svg>
);

export const GlassPauseIcon = (props: Props) => (
  <svg {...base(props)}>
    <rect x="5.5" y="4" width="4.5" height="16" rx="1.4" />
    <rect x="14" y="4" width="4.5" height="16" rx="1.4" />
  </svg>
);

export const GlassSpeakerIcon = ({
  muted = false,
  ...props
}: Props & { muted?: boolean }) => (
  <svg {...base(props)}>
    <path d="M3.5 9.6c0-.8.6-1.4 1.4-1.4h2.7l4.1-3.5c.9-.8 2.3-.1 2.3 1.1v12.4c0 1.2-1.4 1.9-2.3 1.1l-4.1-3.5H4.9c-.8 0-1.4-.6-1.4-1.4V9.6Z" />
    {muted ? (
      <path
        d="m16.5 9.5 5 5m0-5-5 5"
        stroke="currentColor"
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    ) : (
      <path
        d="M16.6 8.6a4.8 4.8 0 0 1 0 6.8M19 6.3a8.2 8.2 0 0 1 0 11.4"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    )}
  </svg>
);

export const GlassExpandIcon = (props: Props) => (
  <svg
    {...base(props)}
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M14.5 4.5h5v5M9.5 19.5h-5v-5M19.5 4.5l-6 6M4.5 19.5l6-6" />
  </svg>
);
