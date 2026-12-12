import type { IconProps } from ".";

/** A picture: a frame with a sun and hills (background photos). */
export function ImageIcon(props: IconProps) {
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
      <circle
        cx="7.08333"
        cy="7.70833"
        r="1.45833"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M2.70833 14.5833L6.875 10.8333L9.58333 13.125L13.125 9.375L17.2917 13.75"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
