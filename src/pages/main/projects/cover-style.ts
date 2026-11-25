// Cover art for projects, categories and videos, like the album art of the sound library:
// each record keeps one gradient (picked from its id), so the same project looks the same everywhere.
const GRADIENTS = [
  "from-sky-400 to-indigo-500",
  "from-violet-400 to-fuchsia-500",
  "from-orange-400 to-red-500",
  "from-emerald-400 to-teal-500",
  "from-amber-300 to-orange-400",
  "from-pink-400 to-rose-500",
  "from-cyan-400 to-blue-600",
  "from-lime-400 to-green-600",
  "from-purple-400 to-pink-400",
  "from-brand-400 to-brand-600",
] as const;

/** The gradient stops (for `bg-linear-to-br`) a record's cover always uses. */
export function coverGradient(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return GRADIENTS[hash % GRADIENTS.length]!;
}

/** Folds case and Vietnamese marks so "du an" finds "Dự án". */
export function searchable(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLocaleLowerCase();
}

export function matches(query: string, text: string): boolean {
  const needle = searchable(query.trim());
  if (!needle) return true;
  const hay = searchable(text);
  return needle.split(/\s+/).every((word) => hay.includes(word));
}
