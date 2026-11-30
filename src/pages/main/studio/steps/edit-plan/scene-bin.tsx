import { useEffect, useRef } from "react";

/** One scene of the video in the editor's bin. */
export interface SceneBinItem {
  /** The scene's number in the video. */
  index: number;
  name: string;
  /** Its picture (the first background it shows). */
  src?: string;
  /** How long it lasts ("0:04"). */
  time: string;
}

// The editor's own palette (the bin is part of its dark screen, whatever the app's theme).
const LINE = "#333333";
const BRIGHT = "#F2F2F2";
const DIM = "#8A8A8A";
const BLUE = "#2D8CEB";

/**
 * The editor's bin once the video is built: every scene of it as a picture with its length, the one at the playhead
 * outlined, and a click on one takes the playhead there. Long videos scroll; while the video plays the scene being
 * shown scrolls into view.
 */
export function SceneBin({ items, active, onPick }: { items: SceneBinItem[]; active: number | undefined; onPick: (index: number) => void }) {
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = scroller.current;
    const cell = box?.querySelector<HTMLElement>('[data-active="true"]');
    if (!box || !cell) return;
    if (cell.offsetTop < box.scrollTop || cell.offsetTop + cell.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTo({ top: Math.max(0, cell.offsetTop - 4), behavior: "smooth" });
    }
  }, [active]);

  return (
    <div ref={scroller} className="relative h-full overflow-y-auto" style={{ scrollbarWidth: "thin", scrollbarColor: `${LINE} transparent` }}>
      <div className="grid" style={{ gridTemplateColumns: "repeat(3, 90px)", columnGap: 6, rowGap: 3, padding: "0 12px 6px" }}>
        {items.map((item) => {
          const on = item.index === active;
          return (
            <button
              key={item.index}
              type="button"
              data-active={on}
              title={item.name}
              onClick={() => onPick(item.index)}
              className="block cursor-pointer text-start outline-none"
            >
              <span className="relative block overflow-hidden" style={{ width: 90, height: 50, borderRadius: 2, background: "#000", boxShadow: on ? `0 0 0 1.5px ${BLUE}` : `0 0 0 1px ${LINE}` }}>
                {item.src && <img src={item.src} alt="" draggable={false} loading="lazy" className="size-full object-cover transition-[filter] hover:brightness-125" />}
                <span className="absolute" style={{ right: 3, bottom: 3, padding: "0 3px", background: "rgba(0,0,0,0.7)", fontSize: 8, fontVariantNumeric: "tabular-nums", color: BRIGHT }}>
                  {item.time}
                </span>
              </span>
              <span className="block truncate" style={{ width: 90, marginTop: 2, fontSize: 8.5, color: on ? BRIGHT : DIM }}>
                {item.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
