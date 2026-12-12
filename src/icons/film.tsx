import type { IconProps } from ".";

/** A strip of film (background videos). */
export function FilmIcon(props: IconProps) {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <rect
        x="2.29167"
        y="3.125"
        width="15.4167"
        height="13.75"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M6.04167 3.125V16.875M13.9583 3.125V16.875M2.29167 7.70833H6.04167M2.29167 12.2917H6.04167M13.9583 7.70833H17.7083M13.9583 12.2917H17.7083"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
