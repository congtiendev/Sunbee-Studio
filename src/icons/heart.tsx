import type { IconProps } from ".";

export function HeartIcon(props: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={16}
      height={16}
      viewBox="0 0 16 16"
      fill="none"
      {...props}
    >
      <path
        d="M8 14.2S1.6 10.4 1.6 5.9a3.3 3.3 0 015.8-2.2L8 4.4l.6-.7a3.3 3.3 0 015.8 2.2C14.4 10.4 8 14.2 8 14.2z"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
