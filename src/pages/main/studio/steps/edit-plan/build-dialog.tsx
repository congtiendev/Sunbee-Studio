import { useCapcutSupport } from "@/hooks/use-capcut-support";
import { MP4_RESOLUTIONS, type Mp4Resolution } from "@shared/edit-plan";
import { loadMp4AutoReview, loadMp4Resolution, saveMp4AutoReview, saveMp4Resolution } from "./mp4-resolution";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useTranslations } from "@/i18n";
import { CheckIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import type { EditBuildSceneStatus } from "@shared/edit-plan";
import {
  formatSceneRanges,
  inSceneRanges,
  parseSceneRanges,
} from "@shared/scene-ranges";
import type { StyleTemplate, VoiceProfile } from "@shared/types";
import { useEffect, useRef, useState } from "react";

/** Select value for "no pick of its own": the skill the script was analyzed with / the genre's voice. */
export const BUILD_DEFAULT = "__default__";

export interface BuildChoices {
  /** The editing skill id, or null for the one the script was analyzed with. */
  editSkillId: string | null;
  /** The narration voice (a library profile id), or null for the genre's default voice. */
  voiceProfileId: string | null;
  /** The scenes to build (inclusive). */
  fromScene: number;
  toScene: number;
  /** Ask the AI again for every scene of the range, ignoring what earlier builds kept. */
  fresh: boolean;
  /** Put the build into a CapCut draft right after it (editing is done in CapCut). */
  exportToCapcut: boolean;
  /** Open the new draft in CapCut after the export (in the background). */
  restartCapcut: boolean;
  /** Then export it to MP4 with CapCut's own export. */
  renderMp4: boolean;
  mp4Resolution: Mp4Resolution;
  /** The video's switch: the AI fixes what it finds on its own (else the user confirms each fix). */
  reviewAutoFix: boolean;
  /** The scenes the user approved: the AI's review leaves them alone (saved on the video). */
  approvedScenes: number[];
  /** Scenes where a swarm of cursors flies over the start (decoration, saved on the video); [] = off. */
  swarmScenes: number[];
}

/** The scene numbers a typed list names ("1, 12, 30-32"), at most 200. */
function sceneNumbers(text: string): number[] {
  const out = new Set<number>();
  for (const [from, to] of parseSceneRanges(text)) {
    for (let n = Math.max(1, from); n <= to && out.size < 200; n++) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * What to set before the video is built: the editing skill and the narration voice, and — scene by scene — what the
 * build will keep as it was built before (nothing asked of the AI again) and what it builds now (new or changed).
 */
export default function BuildDialog({
  open,
  onOpenChange,
  videoId,
  scenes,
  editSkills,
  skillChoice,
  building,
  onStart,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: string;
  /** Per scene up to the last one a build reaches now. */
  scenes: EditBuildSceneStatus[];
  editSkills: StyleTemplate[];
  /** The video's editing skill now (`BUILD_DEFAULT`: none of its own). */
  skillChoice: string;
  building: boolean;
  onStart: (choices: BuildChoices) => void;
}) {
  const t = useTranslations("videoStudio.editPlan.build.dialog");
  const [skill, setSkill] = useState(skillChoice);
  const [voices, setVoices] = useState<VoiceProfile[]>([]);
  const [voice, setVoice] = useState(BUILD_DEFAULT);
  const first = scenes[0]?.index ?? 1;
  const last = scenes.at(-1)?.index ?? 1;
  const [fromDraft, setFromDraft] = useState(String(first));
  const [toDraft, setToDraft] = useState(String(last));
  const [fresh, setFresh] = useState(false);
  const capcutSupported = useCapcutSupport() === true;
  const [capcutOn, setCapcut] = useState(true);
  const capcut = capcutSupported && capcutOn;
  const [restart, setRestart] = useState(true);
  const [mp4, setMp4] = useState(false);
  const [resolution, setResolution] = useState<Mp4Resolution>(loadMp4Resolution);
  const [autoReview, setAutoReview] = useState(loadMp4AutoReview);
  const [autoFix, setAutoFix] = useState(false);
  const [swarm, setSwarm] = useState(false);
  const [swarmText, setSwarmText] = useState("");
  /** Scenes highlighted (dragged over, clicked, typed): not approved until the Duyệt button is pressed. */
  const [selected, setSelected] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  /** Scenes approved as ticked here (starts from what the video has). */
  const [approved, setApproved] = useState<ReadonlySet<number>>(
    () => new Set(),
  );

  // Each opening starts from what the video has now.
  useEffect(() => {
    if (!open) return;
    let active = true;
    setSkill(skillChoice);
    setFresh(false);
    setCapcut(true);
    setRestart(true);
    setMp4(false);
    setAutoReview(loadMp4AutoReview());
    setResolution(loadMp4Resolution());
    setRangeText("");
    setSelected(new Set());
    setApproved(new Set(scenes.filter((s) => s.approved).map((s) => s.index)));
    setFromDraft(String(first));
    setToDraft(String(last));
    Promise.all([apiClient.voiceover.list(), apiClient.videos.get(videoId)])
      .then(([profiles, video]) => {
        if (!active) return;
        setVoices(profiles);
        setAutoFix(video.reviewAutoFix === true);
        setSwarm((video.swarmScenes?.length ?? 0) > 0);
        setSwarmText(formatSceneRanges(video.swarmScenes ?? []));
        setVoice(
          video.voiceProfileId &&
            profiles.some((p) => p.id === video.voiceProfileId)
            ? video.voiceProfileId
            : BUILD_DEFAULT,
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
    // The range starts whole each time the dialog opens; first/last only change with the scenes it lists.
  }, [open, videoId, skillChoice]);

  const from = Number(fromDraft);
  const to = Number(toDraft);
  const rangeOk =
    Number.isInteger(from) &&
    Number.isInteger(to) &&
    from >= first &&
    to <= last &&
    from <= to;
  const inRange = (index: number) => rangeOk && index >= from && index <= to;
  // What each scene will be: outside the range it isn't built at all; inside, a forced build asks the AI again for all.
  const stateOf = (s: EditBuildSceneStatus) =>
    !inRange(s.index)
      ? "skip"
      : fresh || s.state === "build"
        ? "build"
        : "reuse";
  // ---- picking scenes: drag across them (like selecting files), click, Shift-click, or type a range ----
  // This only HIGHLIGHTS scenes (`selected`); the Duyệt / Bỏ duyệt buttons then apply it to `approved`.
  /** The scene last clicked: Shift-click then selects (or unselects) every scene between it and the next click. */
  const lastPicked = useRef<number | null>(null);
  const pick = (index: number, stretch: boolean) => {
    const turnOn = !selected.has(index);
    const anchor = lastPicked.current;
    setSelected((prev) => {
      const next = new Set(prev);
      const [a, b] =
        stretch && anchor !== null
          ? [Math.min(anchor, index), Math.max(anchor, index)]
          : [index, index];
      for (const scene of scenes) {
        if (scene.index < a || scene.index > b) continue;
        if (turnOn) next.add(scene.index);
        else next.delete(scene.index);
      }
      return next;
    });
    lastPicked.current = index;
  };
  /** Dragging: the scene it started on, whether it selects or unselects, and the selection from before it started. */
  const drag = useRef<{
    anchor: number;
    turnOn: boolean;
    base: ReadonlySet<number>;
  } | null>(null);
  /** Selects (or unselects) every scene from where the drag started to `index` — back again shrinks it. */
  const paint = (index: number) => {
    const d = drag.current;
    if (!d) return;
    const [a, b] = [Math.min(d.anchor, index), Math.max(d.anchor, index)];
    const next = new Set(d.base);
    for (const scene of scenes) {
      if (scene.index < a || scene.index > b) continue;
      if (d.turnOn) next.add(scene.index);
      else next.delete(scene.index);
    }
    setSelected(next);
  };
  const startDrag = (index: number) => {
    drag.current = {
      anchor: index,
      turnOn: !selected.has(index),
      base: selected,
    };
    lastPicked.current = index;
    paint(index);
  };
  useEffect(() => {
    const end = () => {
      drag.current = null;
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, []);
  /** The scene tile under the pointer (touch keeps the pointer on the tile it started on, so ask the page). */
  const sceneUnder = (e: React.PointerEvent): number | null => {
    const n = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest("[data-scene]")
      ?.getAttribute("data-scene");
    return n ? Number(n) : null;
  };
  /** The range typed ("1-5, 8, 12-20"): it selects the scenes it names, as they are typed. */
  const [rangeText, setRangeText] = useState("");
  const typeRange = (text: string) => {
    setRangeText(text);
    const ranges = parseSceneRanges(text);
    setSelected(
      new Set(
        scenes
          .filter((scene) => inSceneRanges(scene.index, ranges))
          .map((scene) => scene.index),
      ),
    );
  };
  const typedUnreadable = rangeText.trim() !== "" && selected.size === 0;
  /** Of the highlighted scenes: how many the Duyệt button would add, and how many are approved already. */
  const selectedToApprove = [...selected].filter((i) => !approved.has(i)).length;
  const selectedApproved = selected.size - selectedToApprove;
  /** The buttons: approve / unapprove the selection, then clear it. */
  const approveSelected = () => {
    setApproved((prev) => new Set([...prev, ...selected]));
    clearSelection();
  };
  const unapproveSelected = () => {
    setApproved(
      (prev) => new Set([...prev].filter((index) => !selected.has(index))),
    );
    clearSelection();
  };
  const clearSelection = () => {
    setSelected(new Set());
    setRangeText("");
  };
  /** Many scenes: small tiles in a list that scrolls, instead of big ones. */
  const compact = scenes.length > 24;

  const approvedNow = scenes.filter(
    (s) => inRange(s.index) && approved.has(s.index),
  );
  const reuse = scenes.filter((s) => stateOf(s) === "reuse");
  const toBuild = scenes.filter((s) => stateOf(s) === "build");
  /** Scenes in the range, and how many of them the AI will look at. */
  const inRangeCount = reuse.length + toBuild.length;
  const reviewCount = inRangeCount - approvedNow.length;
  const swarmScenes = swarm ? sceneNumbers(swarmText) : [];
  const swarmUnreadable = swarm && swarmScenes.length === 0;
  /** Scenes built before and unchanged since: the ones a person has usually already seen. */
  const builtScenes = scenes.filter((s) => stateOf(s) === "reuse");
  const unvoiced = scenes.filter((s) => s.voiceMissing && inRange(s.index));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !building && onOpenChange(next)}
    >
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-[min(1400px,96vw)]">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        {/* Settings on the left; the scenes — what is built and what is approved — on the right. */}
        <div className="grid custom-scrollbar min-h-0 flex-1 gap-6 overflow-y-auto pe-1 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold text-gray-800 dark:text-white/90">
                {t("skill")}
              </Label>
              <Select
                value={skill}
                onValueChange={(v) => setSkill(v as string)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {() =>
                      skill === BUILD_DEFAULT
                        ? t("skillDefault")
                        : (editSkills.find((s) => s.id === skill)?.name ?? "")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={BUILD_DEFAULT}>
                    {t("skillDefault")}
                  </SelectItem>
                  {editSkills.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t("skillHint")}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label className="text-sm font-semibold text-gray-800 dark:text-white/90">
                {t("voice")}
              </Label>
              <Select
                value={voice}
                onValueChange={(v) => setVoice(v as string)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {() =>
                      voice === BUILD_DEFAULT
                        ? t("voiceDefault")
                        : (voices.find((p) => p.id === voice)?.name ?? "")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={BUILD_DEFAULT}>
                    {t("voiceDefault")}
                  </SelectItem>
                  {voices.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {unvoiced.length > 0
                  ? t("voiceMissing", { count: unvoiced.length })
                  : t("voiceDone")}
              </p>
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-semibold text-gray-800 dark:text-white/90">
                {t("range")}
              </Label>
              <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
                {t("rangeFrom")}
                <Input
                  type="number"
                  inputMode="numeric"
                  min={first}
                  max={last}
                  className="h-9 w-20"
                  value={fromDraft}
                  onChange={(e) => setFromDraft(e.target.value)}
                />
                {t("rangeTo")}
                <Input
                  type="number"
                  inputMode="numeric"
                  min={first}
                  max={last}
                  className="h-9 w-20"
                  value={toDraft}
                  onChange={(e) => setToDraft(e.target.value)}
                />
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {t("rangeOf", { first, last })}
                </span>
              </div>
              {!rangeOk && (
                <p className="text-xs text-red-500 dark:text-red-400">
                  {t("rangeInvalid", { first, last })}
                </p>
              )}
            </div>

            <label className="flex items-start gap-3 rounded-2xl border border-gray-200 p-3 dark:border-gray-800">
              <Switch
                size="sm"
                checked={fresh}
                onCheckedChange={setFresh}
                aria-label={t("fresh")}
              />
              <span className="space-y-0.5">
                <span className="block text-sm font-semibold text-gray-800 dark:text-white/90">
                  {t("fresh")}
                </span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">
                  {t("freshHint")}
                </span>
              </span>
            </label>

            <label className="flex items-start gap-3 rounded-2xl border border-gray-200 p-3 dark:border-gray-800">
              <Switch
                size="sm"
                checked={autoFix}
                onCheckedChange={setAutoFix}
                aria-label={t("autoFix")}
              />
              <span className="space-y-0.5">
                <span className="block text-sm font-semibold text-gray-800 dark:text-white/90">
                  {t("autoFix")}
                </span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">
                  {t("autoFixHint")}
                </span>
              </span>
            </label>

            <div className="space-y-2 rounded-2xl border border-gray-200 p-3 dark:border-gray-800">
              <label className="flex items-start gap-3">
                <Switch
                  size="sm"
                  checked={swarm}
                  onCheckedChange={(on) => {
                    setSwarm(on);
                    if (on && swarmText.trim() === "") setSwarmText(String(first));
                  }}
                  aria-label={t("swarm")}
                />
                <span className="space-y-0.5">
                  <span className="block text-sm font-semibold text-gray-800 dark:text-white/90">
                    {t("swarm")}
                  </span>
                  <span className="block text-xs text-gray-500 dark:text-gray-400">
                    {t("swarmHint")}
                  </span>
                </span>
              </label>
              {swarm && (
                <div className="space-y-1 ps-12">
                  <Input
                    className="h-9"
                    value={swarmText}
                    placeholder={t("swarmPlaceholder")}
                    aria-label={t("swarmScenes")}
                    onChange={(e) => setSwarmText(e.target.value)}
                  />
                  <p
                    className={cn(
                      "text-xs",
                      swarmUnreadable
                        ? "text-red-500 dark:text-red-400"
                        : "text-gray-500 dark:text-gray-400",
                    )}
                  >
                    {swarmUnreadable
                      ? t("swarmUnreadable")
                      : t("swarmScenesHint", {
                          scenes: formatSceneRanges(swarmScenes),
                        })}
                  </p>
                </div>
              )}
            </div>

            {capcutSupported && (
              <>
                <label className="flex items-start gap-3 rounded-2xl border border-gray-200 p-3 dark:border-gray-800">
                  <Switch
                    size="sm"
                    checked={capcut}
                    onCheckedChange={setCapcut}
                    aria-label={t("capcut")}
                  />
                  <span className="space-y-0.5">
                    <span className="block text-sm font-semibold text-gray-800 dark:text-white/90">
                      {t("capcut")}
                    </span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      {t("capcutHint")}
                    </span>
                  </span>
                </label>

                <label
                  className={cn(
                    "flex items-start gap-3 rounded-2xl border border-gray-200 p-3 dark:border-gray-800",
                    !capcut && "opacity-50",
                  )}
                >
                  <Switch
                    size="sm"
                    checked={capcut && restart}
                    disabled={!capcut}
                    onCheckedChange={setRestart}
                    aria-label={t("restart")}
                  />
                  <span className="space-y-0.5">
                    <span className="block text-sm font-semibold text-gray-800 dark:text-white/90">
                      {t("restart")}
                    </span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      {t("restartHint")}
                    </span>
                  </span>
                </label>

                <label
                  className={cn(
                    "flex items-start gap-3 rounded-2xl border border-gray-200 p-3 dark:border-gray-800",
                    !capcut && "opacity-50",
                  )}
                >
                  <Switch
                    size="sm"
                    checked={capcut && mp4}
                    disabled={!capcut}
                    onCheckedChange={setMp4}
                    aria-label={t("mp4")}
                  />
                  <span className="space-y-0.5">
                    <span className="block text-sm font-semibold text-gray-800 dark:text-white/90">
                      {t("mp4")}
                    </span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      {t("mp4Hint")}
                    </span>
                    <span className="mt-2 flex items-center gap-2" onClick={(e) => e.preventDefault()}>
                      <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{t("mp4Resolution")}</span>
                      <Select
                        value={resolution}
                        disabled={!capcut || !mp4}
                        onValueChange={(v) => {
                          setResolution(v as Mp4Resolution);
                          saveMp4Resolution(v as Mp4Resolution);
                        }}
                      >
                        <SelectTrigger className="h-8 w-28" aria-label={t("mp4Resolution")}>
                          <SelectValue>{() => resolution}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {MP4_RESOLUTIONS.map((r) => (
                            <SelectItem key={r} value={r}>
                              {r}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </span>
                    <span className="mt-2 flex items-center gap-2" title={t("mp4AutoReviewHint")} onClick={(e) => e.preventDefault()}>
                      <Switch
                        size="sm"
                        checked={capcut && mp4 && autoReview}
                        disabled={!capcut || !mp4}
                        onCheckedChange={(on) => {
                          setAutoReview(on);
                          saveMp4AutoReview(on);
                        }}
                        aria-label={t("mp4AutoReview")}
                      />
                      <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{t("mp4AutoReview")}</span>
                    </span>
                  </span>
                </label>
              </>
            )}
          </div>

          <div className="min-w-0">
            <section className="space-y-4 rounded-2xl bg-gray-50 p-4 dark:bg-white/[0.04]">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                  {t("scenes", { to: last })}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {t("summary", {
                    reuse: reuse.length,
                    fresh: toBuild.length,
                    skipped: scenes.length - reuse.length - toBuild.length,
                  })}
                </p>
              </div>

              {/* Approving: what the AI's review leaves alone (its tokens are not spent on it). */}
              <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 dark:border-sky-500/30 dark:bg-sky-500/10">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-72 space-y-1">
                    <h4 className="text-sm font-semibold text-sky-800 dark:text-sky-300">
                      {t("approveTitle")}
                    </h4>
                    <p className="text-xs text-gray-600 dark:text-gray-300">
                      {t("approveIntro")}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-full"
                      disabled={builtScenes.length === 0}
                      title={t("approveBuiltHint")}
                      onClick={() => {
                        setApproved(new Set(builtScenes.map((s) => s.index)));
                        clearSelection();
                      }}
                    >
                      {t("approveBuilt", { count: builtScenes.length })}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-full"
                      onClick={() => {
                        setApproved(
                          new Set(
                            scenes
                              .filter((s) => inRange(s.index))
                              .map((s) => s.index),
                          ),
                        );
                        clearSelection();
                      }}
                    >
                      {t("approveAll")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-full"
                      disabled={approved.size === 0}
                      onClick={() => {
                        setApproved(new Set());
                        clearSelection();
                      }}
                    >
                      {t("approveNone")}
                    </Button>
                  </div>
                </div>

                {/* Pick scenes: drag across the tiles, click, or type which ones ("1-5, 8, 12-20"); then approve them. */}
                <div className="space-y-2">
                  <Input
                    value={rangeText}
                    onChange={(e) => typeRange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && selected.size > 0) {
                        e.preventDefault();
                        approveSelected();
                      }
                    }}
                    placeholder={t("rangePlaceholder")}
                    aria-label={t("rangeLabel")}
                    className="h-9 w-full sm:w-72"
                  />
                  {typedUnreadable && (
                    <p className="text-xs text-red-500 dark:text-red-400">
                      {t("rangeUnreadable")}
                    </p>
                  )}
                  {selected.size > 0 ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-brand-300 bg-white/80 p-2 dark:border-brand-500/40 dark:bg-white/5">
                      <span className="me-auto min-w-0 text-xs font-medium text-gray-700 dark:text-gray-200">
                        {t("selectedSummary", {
                          count: selected.size,
                          list: formatSceneRanges(selected),
                        })}
                        {selectedApproved > 0 && (
                          <span className="ms-1 font-normal text-gray-500 dark:text-gray-400">
                            {t("selectedAlreadyApproved", {
                              count: selectedApproved,
                            })}
                          </span>
                        )}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        className="rounded-full"
                        disabled={selectedToApprove === 0}
                        onClick={approveSelected}
                      >
                        {t("approveSelected", { count: selectedToApprove })}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="rounded-full"
                        disabled={selectedApproved === 0}
                        onClick={unapproveSelected}
                      >
                        {t("unapproveSelected", { count: selectedApproved })}
                      </Button>
                      <button
                        type="button"
                        className="cursor-pointer text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                        onClick={clearSelection}
                      >
                        {t("clearSelection")}
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {t("selectHint")}
                    </p>
                  )}
                </div>

                {/* How much of the range the AI will look at, at a glance. */}
                <div className="space-y-1.5">
                  <div
                    role="img"
                    aria-label={t("reviewSummary", {
                      review: reviewCount,
                      count: approvedNow.length,
                    })}
                    className="flex h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10"
                  >
                    <span
                      className="bg-sky-500 transition-all dark:bg-sky-400"
                      style={{
                        width: `${inRangeCount ? (approvedNow.length / inRangeCount) * 100 : 0}%`,
                      }}
                    />
                    <span
                      className="bg-amber-400 transition-all dark:bg-amber-500"
                      style={{
                        width: `${inRangeCount ? (reviewCount / inRangeCount) * 100 : 0}%`,
                      }}
                    />
                  </div>
                  <p className="text-xs font-medium text-gray-700 dark:text-gray-200">
                    {t("reviewSummary", {
                      review: reviewCount,
                      count: approvedNow.length,
                    })}
                  </p>
                </div>
              </div>

              <ul
                onPointerMove={(e) => {
                  if (!drag.current) return;
                  const n = sceneUnder(e);
                  if (n !== null) paint(n);
                }}
                className={cn(
                  "grid gap-2 select-none",
                  compact
                    ? "custom-scrollbar max-h-72 grid-cols-[repeat(auto-fill,minmax(3.75rem,1fr))] gap-1.5 overflow-y-auto pe-1"
                    : "grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]",
                )}
              >
                {scenes.map((s) => {
                  const state = stateOf(s);
                  const on = approved.has(s.index);
                  const sel = selected.has(s.index);
                  return (
                    <li key={s.index}>
                      <button
                        type="button"
                        aria-pressed={sel}
                        aria-label={t("approveScene", { scene: s.index })}
                        data-scene={s.index}
                        data-selected={sel || undefined}
                        title={
                          compact
                            ? `${t("sceneN", { scene: s.index })} · ${on ? t("tileApproved") : t("tileNotApproved")} · ${t(state === "reuse" ? "tileReuse" : state === "build" ? "tileBuild" : "tileSkip")}`
                            : undefined
                        }
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          // Shift: the whole stretch from the last click; else a drag starts here.
                          if (e.shiftKey) pick(s.index, true);
                          else startDrag(s.index);
                        }}
                        // Keyboard (Enter / Space) only: a mouse click was handled on press.
                        onClick={(e) => {
                          if (e.detail === 0) pick(s.index, false);
                        }}
                        className={cn(
                          "group/tile",
                          compact
                            ? "flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-semibold tabular-nums transition-colors outline-none focus-visible:ring-3 focus-visible:ring-brand-500/30"
                            : "flex w-full cursor-pointer flex-col gap-1.5 rounded-xl border p-2.5 text-start transition-colors outline-none focus-visible:ring-3 focus-visible:ring-brand-500/30",
                          on
                            ? "border-sky-500 bg-sky-50 dark:border-sky-400 dark:bg-sky-500/15"
                            : "border-gray-200 bg-white hover:border-gray-300 dark:border-gray-800 dark:bg-white/[0.03] dark:hover:border-gray-700",
                          // Highlighted (not applied yet): the solid "bôi đen" of a file list — never the
                          // light tint of an approved tile, so the two can't be mistaken for each other.
                          sel &&
                            "border-brand-600 bg-brand-500 ring-2 ring-brand-500/40 ring-offset-1 ring-offset-white dark:border-brand-300 dark:bg-brand-500 dark:ring-offset-gray-900",
                          state === "skip" && "opacity-60",
                        )}
                      >
                        {compact ? (
                          <>
                            <span className="text-gray-800 group-data-[selected]/tile:text-white dark:text-white/90">
                              {s.index}
                            </span>
                            {on ? (
                              <CheckIcon className="size-3 text-sky-600 group-data-[selected]/tile:text-white dark:text-sky-300" />
                            ) : (
                              <span
                                className={cn(
                                  "size-1.5 shrink-0 rounded-full",
                                  state === "reuse" && "bg-emerald-500",
                                  state === "build" && "bg-amber-500",
                                  state === "skip" && "bg-gray-400",
                                )}
                              />
                            )}
                          </>
                        ) : (
                          <>
                            <span className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-gray-800 tabular-nums group-data-[selected]/tile:text-white dark:text-white/90">
                                {t("sceneN", { scene: s.index })}
                              </span>
                              <span
                                className={cn(
                                  "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                                  on
                                    ? "border-sky-500 bg-sky-500 text-white dark:border-sky-400 dark:bg-sky-400"
                                    : "border-gray-300 text-transparent dark:border-gray-700",
                                )}
                              >
                                <CheckIcon className="size-3" />
                              </span>
                            </span>
                            <span
                              className={cn(
                                "text-xs font-medium group-data-[selected]/tile:text-white",
                                on
                                  ? "text-sky-700 dark:text-sky-300"
                                  : "text-amber-700 dark:text-amber-300",
                              )}
                            >
                              {on ? t("tileApproved") : t("tileNotApproved")}
                            </span>
                            <span className="flex items-center gap-1.5 text-[11px] text-gray-500 group-data-[selected]/tile:text-white/85 dark:text-gray-400">
                              <span
                                className={cn(
                                  "size-1.5 shrink-0 rounded-full",
                                  state === "reuse" && "bg-emerald-500",
                                  state === "build" && "bg-amber-500",
                                  state === "skip" && "bg-gray-400",
                                )}
                              />
                              {t(
                                state === "reuse"
                                  ? "tileReuse"
                                  : state === "build"
                                    ? "tileBuild"
                                    : "tileSkip",
                              )}
                            </span>
                          </>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="text-[11px] text-gray-400 dark:text-gray-500">
                {t("shiftHint")}
              </p>
            </section>
          </div>
        </div>

        <DialogFooter>
          {/* The effect of the choices, visible without scrolling. */}
          <p className="me-auto self-center text-xs text-gray-500 dark:text-gray-400">
            {t("footerSummary", {
              review: reviewCount,
              count: approvedNow.length,
            })}
            {selectedToApprove > 0 && (
              <span className="ms-2 font-medium text-amber-600 dark:text-amber-400">
                {t("footerPending", { count: selectedToApprove })}
              </span>
            )}
          </p>
          <Button
            variant="outline"
            disabled={building}
            onClick={() => onOpenChange(false)}
          >
            {t("cancel")}
          </Button>
          <Button
            disabled={
              building || scenes.length === 0 || !rangeOk || swarmUnreadable
            }
            onClick={() =>
              onStart({
                editSkillId: skill === BUILD_DEFAULT ? null : skill,
                voiceProfileId: voice === BUILD_DEFAULT ? null : voice,
                fromScene: from,
                toScene: to,
                fresh,
                exportToCapcut: capcut,
                restartCapcut: capcut && restart,
                renderMp4: capcut && mp4,
                mp4Resolution: resolution,
                reviewAutoFix: autoFix,
                approvedScenes: [...approved].sort((a, b) => a - b),
                swarmScenes,
              })
            }
          >
            {t("start")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
