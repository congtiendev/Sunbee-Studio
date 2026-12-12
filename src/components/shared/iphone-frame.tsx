import { cn } from "@/utils";
import type { CSSProperties, ReactNode } from "react";

/**
 * An iPhone 18 Pro Max, as the transparent mockup picture "mockup-apple-iphone-18-pro-max-2026-transparent.png" of
 * webmobilefirst.com (389 × 800): the picture lies on top, and what the phone shows is cut to the screen by a mask made
 * from the picture's own transparent hole (`iphone-18-screen-mask.png`, the hole filled, so the Dynamic Island cannot
 * leave a gap). Both files are in `public/images/threads-video/`.
 *
 * The phone is 288 px wide; `children` fill its screen (256 × 576 or so), absolutely positioned. Added over the
 * picture: the status bar beside the Dynamic Island and a soft reflection on the glass.
 */
const FRAME = "/images/threads-video/iphone-18-pro-max.png";
const MASK = "/images/threads-video/iphone-18-screen-mask.png";

/** Where the screen is in the 389 × 800 picture (x 17, y 14, 356 × 773), as shares of it. */
const SCREEN: CSSProperties = {
  left: "4.37%",
  top: "1.75%",
  width: "91.5%",
  height: "96.63%",
};

const CUT: CSSProperties = {
  WebkitMaskImage: `url(${MASK})`,
  maskImage: `url(${MASK})`,
  WebkitMaskSize: "100% 100%",
  maskSize: "100% 100%",
  WebkitMaskRepeat: "no-repeat",
  maskRepeat: "no-repeat",
};

const GLASS: CSSProperties = {
  background:
    "linear-gradient(118deg,rgba(255,255,255,0.14) 0%,rgba(255,255,255,0.04) 26%,rgba(255,255,255,0) 42%)",
};

export function IPhoneFrame({
  children,
  className,
  time = "9:41",
  size = "w-72",
  width,
  ...rest
}: {
  children: ReactNode;
  className?: string;
  /** The clock in the status bar. */
  time?: string;
  /** The phone's width (a Tailwind width class); 288 px by default (Threads → Video). */
  size?: string;
  /** The phone's width in px, when it is measured (wins over `size`). */
  width?: number;
} & Record<`data-${string}`, string>) {
  return (
    <div className={cn("mx-auto w-fit px-3 pb-6", className)} {...rest}>
      <div
        className={cn(
          "relative aspect-[389/800] [filter:drop-shadow(0_34px_28px_rgba(0,0,0,0.32))_drop-shadow(0_8px_10px_rgba(0,0,0,0.25))]",
          width === undefined && size,
        )}
        style={width === undefined ? undefined : { width }}
      >
        {/* What the phone shows, cut to its screen */}
        <div className="absolute inset-0" style={CUT}>
          <div className="absolute overflow-hidden bg-[#000]" style={SCREEN}>
            {children}

            {/* Status bar: the clock and the signal either side of the Dynamic Island */}
            <div
              aria-hidden
              className="absolute inset-x-0 top-0 z-20 flex h-[42px] items-center justify-between ps-[26px] pe-[24px] text-white"
            >
              <span className="text-[13px] leading-none font-semibold tracking-tight tabular-nums">
                {time}
              </span>
              <span className="flex items-center gap-[5px]">
                <SignalIcon />
                <WifiIcon />
                <BatteryIcon />
              </span>
            </div>
          </div>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 z-30"
            style={GLASS}
          />
        </div>

        {/* The phone itself, over it */}
        <img
          src={FRAME}
          alt=""
          draggable={false}
          className="pointer-events-none absolute inset-0 size-full select-none"
        />
      </div>
    </div>
  );
}

function SignalIcon() {
  return (
    <svg
      viewBox="0 0 18 11"
      className="h-[10px] w-auto"
      fill="currentColor"
      aria-hidden
    >
      <rect x="0" y="7" width="3" height="4" rx="0.8" />
      <rect x="5" y="4.5" width="3" height="6.5" rx="0.8" />
      <rect x="10" y="2" width="3" height="9" rx="0.8" />
      <rect x="15" y="0" width="3" height="11" rx="0.8" />
    </svg>
  );
}

function WifiIcon() {
  return (
    <svg
      viewBox="0 0 16 11"
      className="h-[10px] w-auto"
      fill="currentColor"
      aria-hidden
    >
      <path d="M8 2.2c2.3 0 4.4.9 6 2.4l.9-1A10.3 10.3 0 0 0 8 .8C5.2.8 2.7 1.9.9 3.7l.9 1A8.6 8.6 0 0 1 8 2.2Z" />
      <path d="M8 5.6c1.4 0 2.7.5 3.7 1.4l.9-1A7 7 0 0 0 8 4.2 7 7 0 0 0 3.4 6l.9 1A5.4 5.4 0 0 1 8 5.6Z" />
      <path d="M8 8.8c.7 0 1.3.3 1.8.7L8 11 6.2 9.5c.5-.4 1.1-.7 1.8-.7Z" />
    </svg>
  );
}

function BatteryIcon() {
  return (
    <svg viewBox="0 0 27 12" className="h-[11px] w-auto" aria-hidden>
      <rect
        x="0.5"
        y="0.5"
        width="22"
        height="11"
        rx="3.2"
        fill="none"
        stroke="currentColor"
        opacity="0.45"
      />
      <rect x="2" y="2" width="19" height="8" rx="2" fill="currentColor" />
      <path
        d="M24 4v4c.9-.3 1.5-1.1 1.5-2S24.9 4.3 24 4Z"
        fill="currentColor"
        opacity="0.5"
      />
    </svg>
  );
}
