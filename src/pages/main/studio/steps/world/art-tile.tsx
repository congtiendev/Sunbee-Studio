import { FlagIcon } from "@/icons";
import { cn } from "@/utils/cn";
import { BACKDROP_CLASS, type Backdrop } from "./backdrop";

export default function ArtTile({
  src,
  label,
  tags = [],
  flagged,
  backdrop,
  imageClass,
  onOpen,
}: {
  src: string;
  label: string;
  /** Small chips under the name: how the picture was made, and what part of the frame it is. */
  tags?: string[];
  flagged: boolean;
  backdrop: Backdrop;
  imageClass: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "group relative flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-lg border-2 text-start transition-colors",
        flagged
          ? "border-red-500"
          : "border-gray-200 hover:border-brand-500 dark:border-gray-800 dark:hover:border-brand-500",
      )}
    >
      <span className={cn("block p-1", BACKDROP_CLASS[backdrop])}>
        <img
          src={src}
          alt={label}
          loading="lazy"
          className={cn("w-full object-contain", imageClass)}
        />
      </span>
      <span className="line-clamp-2 px-2 pt-1.5 text-xs leading-snug text-gray-700 dark:text-gray-300">
        {label}
      </span>
      {tags.length > 0 && (
        <span className="flex flex-wrap gap-1 px-2 pt-1 pb-2">
          {tags.map((tag) => (
            <span
              key={tag}
              className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-600 dark:bg-white/10 dark:text-gray-300"
            >
              {tag}
            </span>
          ))}
        </span>
      )}
      {flagged && (
        <span className="absolute inset-e-1 top-1 rounded-full bg-red-500 p-1 text-white">
          <FlagIcon className="size-3" />
        </span>
      )}
    </button>
  );
}
