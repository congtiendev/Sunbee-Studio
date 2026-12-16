import { useEffect, useState } from "react";

/** The CSS family of a CapCut font loaded from Sunbee (the cover editor names them the same way). */
export const filmFontFamily = (id: string) => `capcut-${id}`;

const fonts = new Map<string, Promise<boolean>>();
function loadFilmFont(id: string): Promise<boolean> {
  let known = fonts.get(id);
  if (!known) {
    known = new FontFace(filmFontFamily(id), `url(/api/capcut-templates/fonts/${encodeURIComponent(id)})`).load().then(
      (face) => {
        document.fonts.add(face);
        return true;
      },
      () => false,
    );
    fonts.set(id, known);
  }
  return known;
}

/** Loads these fonts; answers which of them are in (the caller draws again as they arrive). */
export function useFilmFonts(ids: string[]): Set<string> {
  const key = [...new Set(ids)].join("|");
  const [ready, setReady] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    let active = true;
    for (const id of key.split("|").filter(Boolean))
      void loadFilmFont(id).then((ok) => {
        if (active && ok) setReady((now) => (now.has(id) ? now : new Set(now).add(id)));
      });
    return () => {
      active = false;
    };
  }, [key]);
  return ready;
}
