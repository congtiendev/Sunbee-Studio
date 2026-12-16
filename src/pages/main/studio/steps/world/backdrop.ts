export const BACKDROPS = ["checker", "light", "dark"] as const;
export type Backdrop = (typeof BACKDROPS)[number];

/** What a cutout is shown on: a pale figure disappears on white, a dark one on black. */
export const BACKDROP_CLASS: Record<Backdrop, string> = {
  checker:
    "bg-[repeating-conic-gradient(#d1d5db_0_25%,#f3f4f6_0_50%)] bg-size-[16px_16px] dark:bg-[repeating-conic-gradient(#374151_0_25%,#4b5563_0_50%)]",
  light: "bg-white",
  dark: "bg-gray-900",
};
