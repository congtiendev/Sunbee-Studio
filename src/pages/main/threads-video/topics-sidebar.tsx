import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { PencilIcon, PlusIcon, TrashBinIcon } from "@/icons";
import { IconButton } from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { cn } from "@/utils";
import type {
  ThreadsAutoSettings,
  ThreadsConnection,
  ThreadsCounts,
  ThreadsTopic,
} from "@shared/threads-video";
import type { ReactNode } from "react";
import { HEAD } from "./make/cards-shared";
import { AccountBar } from "./connection-card";

/** The lists that are not one topic. Anything else selected is a topic's id. */
export const ALL = "all";
export const SAVED = "saved";
export const UNSORTED = "unsorted";
/** The videos that were built (shown in place of the posts). */
export const BUILT = "built";

const AUTO_HOURS = [3, 6, 12, 24];

/** One line of the sidebar: a list or a topic, with how many posts it holds. */
function Entry({
  active,
  label,
  hint,
  count,
  auto,
  onSelect,
  actions,
}: {
  active: boolean;
  label: string;
  /** A quiet second line (a topic's tags and words). */
  hint?: string;
  count: number;
  auto?: string;
  onSelect: () => void;
  /** Buttons that show in place of the count while the line is hovered. */
  actions?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "group relative flex items-center rounded-lg transition-colors",
        active ? "bg-[#2A2A2A]" : "hover:bg-white/[0.05]",
      )}
    >
      {active && (
        <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-[#2D8CEB]" />
      )}
      <button
        type="button"
        onClick={onSelect}
        aria-current={active}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg py-2 ps-3.5 pe-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-[#2D8CEB]/60"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className={cn(
              "flex items-center gap-1.5 truncate text-[13px] font-medium",
              active ? "text-white" : "text-[#D4D4D4]",
            )}
          >
            <span className="truncate">{label}</span>
            {auto && (
              <span className="shrink-0 rounded bg-[#2D8CEB]/15 px-1 py-px text-[9px] font-semibold tracking-wide text-[#4BA3FF] uppercase">
                {auto}
              </span>
            )}
          </span>
          {hint && (
            <span className="truncate text-[11px] text-[#7A7A7A]">{hint}</span>
          )}
        </span>
        <span
          className={cn(
            "shrink-0 text-xs tabular-nums",
            active ? "text-[#CFE6FF]" : "text-[#8A8A8A]",
            actions && "group-focus-within:hidden group-hover:hidden",
          )}
        >
          {count}
        </span>
      </button>
      {actions && (
        <span className="hidden shrink-0 items-center pe-1.5 group-focus-within:flex group-hover:flex">
          {actions}
        </span>
      )}
    </div>
  );
}

/**
 * The one sidebar of the page: who is signed in, the lists, the topics (new, edit and delete live on their lines) and
 * the automatic refresh at the bottom. The posts take the rest of the page.
 */
export function TopicsSidebar({
  connection,
  onConnection,
  counts,
  topics,
  selected,
  onSelect,
  busy,
  auto,
  onAuto,
  onAddTopic,
  onEditTopic,
  onDeleteTopic,
}: {
  connection: ThreadsConnection;
  onConnection: (connection: ThreadsConnection) => void;
  counts: ThreadsCounts;
  topics: ThreadsTopic[];
  selected: string;
  onSelect: (id: string) => void;
  busy: boolean;
  auto: ThreadsAutoSettings | null;
  onAuto: (
    patch: Partial<Pick<ThreadsAutoSettings, "enabled" | "intervalHours">>,
  ) => void;
  onAddTopic: () => void;
  onEditTopic: (topic: ThreadsTopic) => void;
  onDeleteTopic: (topic: ThreadsTopic) => void;
}) {
  const t = useTranslations("threadsVideo");
  return (
    <aside className="flex min-h-0 flex-col border-b border-[#2E2E2E] bg-[#1B1B1B] lg:w-72 lg:shrink-0 lg:border-e lg:border-b-0">
      <AccountBar connection={connection} onChange={onConnection} />

      <div className="flex custom-scrollbar min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-2">
        <Entry
          active={selected === ALL}
          onSelect={() => onSelect(ALL)}
          label={t("topics.all")}
          count={counts.total}
        />
        <Entry
          active={selected === SAVED}
          onSelect={() => onSelect(SAVED)}
          label={t("topics.saved")}
          count={counts.saved}
        />
        <Entry
          active={selected === UNSORTED}
          onSelect={() => onSelect(UNSORTED)}
          label={t("topics.unsorted")}
          count={counts.unsorted}
        />

        <div className="mx-1 my-2 border-t border-[#2E2E2E]" />
        <Entry
          active={selected === BUILT}
          onSelect={() => onSelect(BUILT)}
          label={t("topics.built")}
          count={counts.built}
        />

        <div className="mt-3 flex items-center justify-between ps-3.5 pe-1">
          <span className="text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase">
            {t("topics.title")}
          </span>
          <IconButton
            title={t("topics.add")}
            className="size-7 bg-white/[0.06]"
            onClick={onAddTopic}
          >
            <PlusIcon className="size-4" />
          </IconButton>
        </div>

        {topics.length === 0 ? (
          <p className="px-3.5 py-2 text-xs leading-relaxed text-[#7A7A7A]">
            {t("topics.empty")}
          </p>
        ) : (
          topics.map((topic) => (
            <Entry
              key={topic.id}
              active={selected === topic.id}
              onSelect={() => onSelect(topic.id)}
              label={topic.name}
              auto={topic.auto ? t("topics.autoBadge") : undefined}
              hint={
                topic.auto
                  ? undefined
                  : [
                      ...topic.tags.map((tag) => `#${tag}`),
                      ...topic.keywords,
                    ].join(" · ") || undefined
              }
              count={topic.postCount}
              actions={
                <>
                  <IconButton
                    title={t("topics.edit")}
                    className="size-7"
                    disabled={busy}
                    onClick={() => onEditTopic(topic)}
                  >
                    <PencilIcon className="size-3.5" />
                  </IconButton>
                  <IconButton
                    title={t("topics.delete")}
                    className="size-7"
                    disabled={busy}
                    onClick={() => onDeleteTopic(topic)}
                  >
                    <TrashBinIcon className="size-3.5" />
                  </IconButton>
                </>
              }
            />
          ))
        )}
      </div>

      {/* The automatic refresh */}
      <div className="flex flex-col gap-2 border-t border-[#2E2E2E] p-3.5">
        <div className="flex items-center justify-between gap-3">
          <span
            className={cn(HEAD, "h-auto border-0 p-0")}
            title={t("auto.hint")}
          >
            {t("auto.title")}
          </span>
          <Switch
            size="sm"
            checked={auto?.enabled ?? false}
            disabled={auto === null}
            onCheckedChange={(enabled) => onAuto({ enabled })}
            aria-label={t("auto.title")}
          />
        </div>
        <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#121212] p-0.5">
          {AUTO_HOURS.map((hours) => (
            <button
              key={hours}
              type="button"
              disabled={auto === null}
              onClick={() => onAuto({ intervalHours: hours })}
              className={cn(
                "h-7 cursor-pointer rounded-md text-[11px] font-medium transition-colors disabled:cursor-not-allowed",
                auto?.intervalHours === hours
                  ? "bg-[#2A2A2A] text-white"
                  : "text-[#8A8A8A] hover:text-[#E5E5E5]",
              )}
            >
              {hours}h
            </button>
          ))}
        </div>
        <p className="truncate text-[11px] text-[#6E6E6E]">
          {auto?.lastRunAt
            ? t("auto.lastRun", {
                time: new Date(auto.lastRunAt).toLocaleString(),
              })
            : t("auto.never")}
        </p>
      </div>
    </aside>
  );
}
