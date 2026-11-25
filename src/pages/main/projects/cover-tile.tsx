import type { IconProps } from "@/icons";
import { PlusIcon } from "@/icons";
import { coverGradient } from "@/pages/main/projects/cover-style";
import ItemActionsMenu from "@/pages/main/projects/item-actions-menu";
import { cn } from "@/utils";
import type { ComponentType } from "react";
import { Link } from "react-router";

/**
 * A project or category as a gradient tile (like the sound library's category tiles): its name,
 * a line of counts, a big faint icon; a link or a button, with the ⋮ menu on top.
 */
export function CoverTile({
  id,
  name,
  detail,
  Icon,
  to,
  onClick,
  selected,
  onRename,
  onDelete,
}: {
  id: string;
  name: string;
  detail: string;
  Icon: ComponentType<IconProps>;
  to?: string;
  onClick?: () => void;
  selected?: boolean;
  onRename: () => void;
  onDelete: () => void;
}) {
  const body = (
    <>
      <Icon className="absolute end-3 bottom-3 size-9 opacity-30 transition-opacity group-hover:opacity-60" />
      <span className="line-clamp-2 pe-8 text-base leading-tight font-semibold" title={name}>
        {name}
      </span>
      <span className="mt-auto text-xs text-white/85">{detail}</span>
    </>
  );
  const tile = cn(
    "flex h-28 w-full cursor-pointer flex-col overflow-hidden rounded-xl bg-linear-to-br p-3.5 text-start text-white shadow-theme-xs outline-hidden transition-transform hover:-translate-y-0.5 focus-visible:ring-3 focus-visible:ring-brand-500/40",
    coverGradient(id),
    selected && "ring-3 ring-gray-900/70 dark:ring-white/80",
  );

  return (
    <div className="group relative">
      {to ? (
        <Link to={to} className={tile}>
          {body}
        </Link>
      ) : (
        <button type="button" onClick={onClick} aria-pressed={selected} className={tile}>
          {body}
        </button>
      )}
      <ItemActionsMenu
        label={name}
        onRename={onRename}
        onDelete={onDelete}
        className="absolute end-2 top-2 size-8 rounded-full text-white/80 hover:bg-white/20 hover:text-white dark:text-white/80 dark:hover:bg-white/20 dark:hover:text-white"
      />
    </div>
  );
}

/** The dashed tile that adds one more. */
export function AddTile({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-28 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-gray-300 text-sm font-medium text-gray-500 transition-colors hover:border-brand-400 hover:text-brand-500 dark:border-gray-700 dark:text-gray-400 dark:hover:border-brand-500/60 dark:hover:text-brand-400"
    >
      <PlusIcon className="size-5" />
      {label}
    </button>
  );
}
