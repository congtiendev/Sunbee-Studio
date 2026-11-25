// A scene's numbered cover tile (steps 1 and 2), coloured by its role in the story — like the
// sound library's category art, so the same kind of scene looks the same everywhere.
const ROLE_GRADIENTS: Record<string, string> = {
  hook: "from-orange-400 to-red-500",
  context: "from-sky-400 to-indigo-500",
  buildup: "from-cyan-400 to-blue-600",
  keyPoint: "from-brand-400 to-brand-600",
  emotionalBeat: "from-pink-400 to-rose-500",
  proof: "from-emerald-400 to-teal-500",
  transition: "from-slate-400 to-slate-600",
  callToAction: "from-amber-300 to-orange-400",
  outro: "from-violet-400 to-fuchsia-500",
};

/** Gradient stops (for `bg-linear-to-br`) of a scene's cover. */
export function roleGradient(role: string | undefined): string {
  return (role && ROLE_GRADIENTS[role]) || "from-gray-400 to-gray-600";
}
