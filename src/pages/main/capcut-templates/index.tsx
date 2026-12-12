import { NameDialog } from "@/components/shared/name-dialog";
import { AddNameDialog } from "./add-name-dialog";
import { AutoBoundary } from "./auto-boundary";
import { AutoStudio } from "./auto-studio";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import {
  LiveCursors,
  MIN_CREW,
} from "@/pages/main/studio/steps/script/live-cursors";
import { HEAD, WORKSPACE } from "@/pages/main/threads-video/make/cards-shared";
import { cn, slugOf } from "@/utils";
import {
  type CapcutCoverImage,
  type CapcutTemplate,
  type CapcutTemplateJob,
  type CapcutTemplateLive,
  type CapcutTemplateWork,
  projectNameOf,
} from "@shared/capcut-templates";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { EditorBar } from "./editor-bar";
import { fileIdOfDrop } from "./media-drag";
import { CoverScreen, renderCover } from "./cover-panel";
import { Viewer } from "./viewer";
import { MediaPanel } from "./media-panel";
import { TemplateInspector, type InspectorTab } from "./inspector";
import { Timeline } from "./timeline";
import { agentsOf, shareOf, stepsOf, teamOf } from "./live-agents";
import { LiveSteps } from "./live-steps";
import { sameWork, savedWork } from "./work";
import { TemplateGrid } from "./template-grid";

/** `?id=` while a link is being read (the new template has no id yet). */
const NEW_ID = "new";

/**
 * The work with its cover drawn as the page shows it (CapCut's list picture and its render of the cover are made only
 * when the cover is edited in CapCut). A cover that can't be drawn leaves CapCut's pictures as they are.
 */
async function withCoverImage(
  tpl: CapcutTemplate,
  work: CapcutTemplateWork,
): Promise<CapcutTemplateWork & { coverImage: CapcutCoverImage | null }> {
  const coverImage = await renderCover(tpl, work).catch(() => null);
  return { ...work, coverImage };
}

/**
 * A template's name in the address (`?template=ho-tren-nui-7421…-1a2b3c4d`): its title as a slug, its CapCut id, then
 * the start of its own id (copies made by "Đăng thành mẫu mới" share the CapCut id).
 */
const slugFor = (tpl: CapcutTemplate) =>
  `${slugOf(tpl.title, "mau")}-${tpl.templateId}-${tpl.id.slice(0, 8)}`;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** A job under way on the page: which, on which template, and how it ended. */
interface Running {
  job: CapcutTemplateJob;
  rowId: string | null;
  ended: boolean;
  error: string | null;
  /** What the job answered (shown during the finale; put in the list when it is over). */
  result: CapcutTemplate | null;
  note: string | null;
}

/** How often the page asks the server how the job is going (ms). */
const POLL_MS = 400;
/** The workspace is never shorter than this (px). */
const MIN_WORKSPACE_PX = 520;

/**
 * The workspace takes the rest of the window exactly, so the page itself never scrolls (its panels do) — as on
 * Threads → Video. Below 1024 px wide the page scrolls as usual.
 */
function useFillHeight() {
  const ref = useRef<HTMLDivElement>(null);
  const [fill, setFill] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const root = document.documentElement;
      if (window.innerWidth < 1024) {
        root.style.overflow = "";
        return setFill(null);
      }
      root.style.overflow = "hidden";
      window.scrollTo(0, 0);
      const below =
        parseFloat(getComputedStyle(el.parentElement!).paddingBottom) || 0;
      setFill(
        Math.max(
          MIN_WORKSPACE_PX,
          Math.floor(
            window.innerHeight - el.getBoundingClientRect().top - below,
          ),
        ),
      );
    };
    measure();
    window.addEventListener("resize", measure);
    const watch = new ResizeObserver(measure);
    watch.observe(document.body);
    return () => {
      window.removeEventListener("resize", measure);
      watch.disconnect();
      document.documentElement.style.overflow = "";
    };
  }, []);
  return { ref, fill };
}

/**
 * "Mẫu CapCut" (Production): paste a template link, Sunbee reads the template and makes a CapCut PC project from it,
 * then exports and compares it with the preview. A dark workspace: the templates on the left, the picked one on a
 * phone in the middle, its details — or the job under way, step by step with its agents — on the right.
 * Rules: skill `capcut-templates`.
 */
export default function CapcutTemplatesPage() {
  const t = useTranslations("capcutTemplates");
  const tLive = useTranslations("capcutTemplates.live");
  const tPublish = useTranslations("capcutTemplates.publish");
  const { ref: workspace, fill } = useFillHeight();
  const [templates, setTemplates] = useState<CapcutTemplate[] | null>(null);
  // No `?id=`: the templates as a grid. `?id=<row>`: that template's workspace (a reload or Back keeps the view).
  const [query, setQuery] = useSearchParams();
  const slugParam = query.get("template");
  // `?make=1`: "Tạo template" (2 photos + a song → projects in learned styles).
  const making = query.get("make") === "1";
  const showList = slugParam === null;
  /** Opens a template's workspace (by its slug), the one for a link being read (NEW_ID), or the grid (null). */
  const openTemplate = (
    target: CapcutTemplate | typeof NEW_ID | null,
    replace = false,
  ) =>
    setQuery(
      target === null
        ? {}
        : {
            template: target === NEW_ID ? NEW_ID : slugFor(target),
          },
      { replace },
    );
  /** A template made by "Tạo template": the list read again (it is new), then its page (`?template=…`). */
  const openMade = async (rowId: string) => {
    const fresh = await apiClient.capcutTemplates.list().catch(() => null);
    if (!fresh) return;
    setTemplates(fresh);
    const tpl = fresh.find((x) => x.id === rowId);
    if (tpl) openTemplate(tpl);
  };
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<Running | null>(null);
  const [live, setLive] = useState<CapcutTemplateLive | null>(null);
  /** "Tạo dự án" asks the project's name first (4/12/2026, the user: "can I name the project?"). */
  const [naming, setNaming] = useState(false);
  /** "Đăng thành mẫu mới": the copy's name being asked (from which template, the name offered). */
  const [copying, setCopying] = useState<{
    from: string;
    name: string;
    /** Make the copy's own CapCut project at once. */
    build: boolean;
  } | null>(null);
  /** The open template's CapCut project: can it sync, how many edits wait in CapCut, is it open there. */
  const [sync, setSync] = useState<{
    id: string;
    syncable: boolean;
    waiting: number;
    open: boolean;
  } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  // What the user set on each template (slots' picks + voice), shared by the panel and the stage's preview.
  const [works, setWorks] = useState<Record<string, CapcutTemplateWork>>({});
  const workOf = (tpl: CapcutTemplate) => works[tpl.id] ?? savedWork(tpl);
  const setWork = (id: string, work: CapcutTemplateWork) =>
    setWorks((all) => ({ ...all, [id]: work }));
  /** The work as it goes out: one entry per slot. */
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("slots");
  /** The cover's line picked on the stage ("Ảnh bìa" tab: the stage shows the cover, the sidebar its tools). */
  const [coverPick, setCoverPick] = useState<number | null>(null);
  /** The audio clip selected on the timeline ("music" or a voice line's id). */
  const [selectedClip, setSelectedClip] = useState<string | null>(null);
  const selectClip = (key: string) => {
    setSelectedClip(key);
    setInspectorTab("audio");
  };
  /** A new, empty voice line at the playhead (on a main-track cut when it starts there); the voice tab opens for it. */
  const addLine = (tpl: CapcutTemplate, startMs: number) => {
    const work = currentWork(tpl);
    const at = Math.round(startMs);
    const segment = tpl.segments
      .filter((s) => s.track === 0)
      .findIndex((s) => s.startMs === at);
    const voice = work.voice ?? { profileId: "", volume: 1, lines: [] };
    const id = crypto.randomUUID();
    setWork(tpl.id, {
      ...work,
      voice: {
        ...voice,
        lines: [
          ...voice.lines,
          {
            id,
            text: "",
            startMs: at,
            ...(segment >= 0 ? { segment } : {}),
          },
        ].sort((a, b) => a.startMs - b.startMs),
      },
    });
    setSelectedClip(id);
    setInspectorTab("audio");
  };
  const currentWork = (tpl: CapcutTemplate): CapcutTemplateWork => {
    const work = workOf(tpl);
    const slots = tpl.media.filter((m) => m.kind === "slot").length;
    return {
      ...work,
      photoFileIds: Array.from(
        { length: slots },
        (_, i) => work.photoFileIds[i] ?? "",
      ),
    };
  };
  const [versionsKey, setVersionsKey] = useState(0);
  /** Puts a library file in a slot (1-based), or in the first empty one (the last slot when all are full). */
  const placeFile = (tpl: CapcutTemplate, fileId: string, slot?: number) => {
    const work = currentWork(tpl);
    const ids = [...work.photoFileIds];
    if (ids.length === 0) return;
    const empty = ids.findIndex((id) => !id);
    const index = slot ? slot - 1 : empty >= 0 ? empty : ids.length - 1;
    ids[index] = fileId;
    setWork(tpl.id, { ...work, photoFileIds: ids });
  };
  const [dropError, setDropError] = useState<string | null>(null);
  /** The video on the monitor: the timeline's transport and playhead drive it. */
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let active = true;
    apiClient.capcutTemplates
      .list()
      .then((list) => active && setTemplates(list))
      .catch((err) => active && setError(errorMessage(err)));
    return () => {
      active = false;
    };
  }, []);

  // While a job runs, follow its steps on the server.
  const polling = running !== null && !running.ended;
  useEffect(() => {
    if (!polling) return;
    let active = true;
    const tick = () =>
      apiClient.capcutTemplates
        .live()
        .then((next) => active && setLive(next))
        .catch(() => {});
    void tick();
    const timer = setInterval(tick, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [polling]);

  /** One name for the template and its CapCut project; a note when CapCut kept the old one (it was running). */
  const rename = async (tpl: CapcutTemplate, name: string) => {
    const result = await apiClient.capcutTemplates.rename(tpl.id, name);
    upsert(result.template);
    setNotes((n) => ({ ...n, [tpl.id]: result.note ?? "" }));
  };
  /** "Lưu bản nháp": the work kept as the next version, and the page goes on from it as kept (cleaned by the server). */
  const saveWork = async (tpl: CapcutTemplate) => {
    const saved = await apiClient.capcutTemplates.saveDraft(
      tpl.id,
      currentWork(tpl),
    );
    upsert(saved);
    setWork(saved.id, savedWork(saved));
    setVersionsKey((k) => k + 1);
  };
  const upsert = (next: CapcutTemplate) =>
    setTemplates((list) =>
      (list ?? []).some((x) => x.id === next.id)
        ? (list ?? []).map((x) => (x.id === next.id ? next : x))
        : [next, ...(list ?? [])],
    );

  const runJob = async (
    job: CapcutTemplateJob,
    rowId: string | null,
    action: () => Promise<{ template: CapcutTemplate; note?: string }>,
  ) => {
    setLive(null);
    setError(null);
    setRunning({
      job,
      rowId,
      ended: false,
      error: null,
      result: null,
      note: null,
    });
    let result: { template: CapcutTemplate; note?: string } | null = null;
    let failure: string | null = null;
    try {
      result = await action();
    } catch (err) {
      failure = errorMessage(err);
    }
    // The last steps as the server left them, then the finale.
    setLive(await apiClient.capcutTemplates.live().catch(() => null));
    if (result && job !== "add") upsert(result.template);
    setRunning({
      job,
      rowId,
      ended: true,
      error: failure,
      result: result?.template ?? null,
      note: result?.note ?? null,
    });
  };

  const finish = () => {
    const done = running;
    if (done?.result) {
      if (done.job === "add") {
        upsert(done.result);
        openTemplate(done.result, true);
      }
      if (done.note) setNotes((n) => ({ ...n, [done.result!.id]: done.note! }));
    }
    // A link that could not be read: back to the grid, where the error shows.
    else if (done?.job === "add" && slugParam === NEW_ID)
      openTemplate(null, true);
    setRunning(null);
    setLive(null);
  };

  // A pasted link is named first (4/12/2026, the user: "before cloning, pop up a rename"), then read.
  const [addingLink, setAddingLink] = useState<string | null>(null);
  const add = () => {
    const value = link.trim();
    if (!value || running) return;
    setAddingLink(value);
  };
  const addNamed = (value: string, name: string) => {
    setAddingLink(null);
    if (running) return;
    if (showList) openTemplate(NEW_ID);
    void runJob("add", null, async () => {
      const template = await apiClient.capcutTemplates.add(
        value,
        name || undefined,
      );
      setLink("");
      return { template };
    });
  };

  const list = templates ?? [];
  // The ids at the end of `?template=` pick the template (so a renamed title still opens it): its own id's start, else
  // (an address from before copies) its CapCut id.
  const selectedId =
    slugParam === null || slugParam === NEW_ID
      ? slugParam
      : (list.find((x) => slugParam.endsWith(`-${x.id.slice(0, 8)}`))?.id ??
        list.find((x) => slugParam.endsWith(`-${x.templateId}`))?.id ??
        null);
  const selected =
    running?.job === "add"
      ? running.result
      : (list.find((x) => x.id === (running?.rowId ?? selectedId)) ?? null);
  const steps = running ? stepsOf(running.job, live) : [];
  const coverOpen = inspectorTab === "cover" && Boolean(selected?.cover);
  // The cover takes the stage: the video stops there.
  useEffect(() => {
    if (coverOpen) video.current?.pause();
  }, [coverOpen]);

  // Two-way sync (4/12/2026): whether CapCut has edits on the project that the page hasn't taken yet — asked when the
  // template opens and each time the window comes back into focus (from CapCut).
  const syncWork = useRef<() => CapcutTemplateWork | null>(() => null);
  useEffect(() => {
    syncWork.current = () => (selected ? currentWork(selected) : null);
  });
  const syncId = selected?.project ? selected.id : null;
  const syncStamp = selected?.project?.createdAt ?? "";
  useEffect(() => {
    if (!syncId) return;
    let active = true;
    const check = () => {
      const work = syncWork.current();
      if (!work) return;
      apiClient.capcutTemplates
        .pullFromCapcut(syncId, work, false)
        .then(
          (pulled) =>
            active &&
            setSync({
              id: syncId,
              syncable: pulled.syncable,
              waiting: pulled.changes.length,
              open: pulled.open,
            }),
        )
        .catch(() => {});
    };
    check();
    window.addEventListener("focus", check);
    return () => {
      active = false;
      window.removeEventListener("focus", check);
    };
  }, [syncId, syncStamp]);

  // Delete / Backspace removes what is selected (4/12/2026, the user: "select it, press Delete"): a voice line, the
  // picked music (back to the template's own, as placed in the template) or a slot's picture. Not while typing.
  const removeSelected = useRef<() => void>(() => {});
  useEffect(() => {
    removeSelected.current = () => {
      if (!selected || !selectedClip || running) return;
      const work = currentWork(selected);
      if (selectedClip === "music") {
        if (work.music) setWork(selected.id, { ...work, music: null });
      } else if (selectedClip.startsWith("slot:")) {
        const index = Number(selectedClip.slice(5));
        const ids = [...work.photoFileIds];
        if (ids[index]) {
          ids[index] = "";
          setWork(selected.id, { ...work, photoFileIds: ids });
        }
      } else if (work.voice) {
        setWork(selected.id, {
          ...work,
          voice: {
            ...work.voice,
            lines: work.voice.lines.filter((l) => l.id !== selectedClip),
          },
        });
        setSelectedClip(null);
      }
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const el = e.target as HTMLElement | null;
      if (
        el?.closest("input, textarea, select, [contenteditable='true']") ||
        document.querySelector("[role='dialog']")
      )
        return;
      e.preventDefault();
      removeSelected.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  /** Media dropped on the monitor or a timeline clip: into the library if needed, then that slot. */
  const dropMedia = (slot: number, data: DataTransfer) => {
    if (!selected) return;
    setDropError(null);
    fileIdOfDrop(data)
      .then((fileId) => {
        if (fileId) placeFile(selected, fileId, slot);
      })
      .catch((err) => setDropError(errorMessage(err)));
  };
  const failed = Boolean(running?.error);

  return (
    <>
      <PageMeta title={t("title")} description={t("intro")} />
      <PageBreadcrumb pageTitle={t("title")} />
      <div
        ref={workspace}
        style={fill ? { height: fill } : undefined}
        className={cn(WORKSPACE, "relative flex flex-col")}
      >
        {making && showList ? (
          <AutoBoundary onBack={() => setQuery({})}>
            <AutoStudio
              onBack={() => setQuery({})}
              build={query.get("build")}
              onOpenTemplate={openMade}
            />
          </AutoBoundary>
        ) : showList ? (
          <TemplateGrid
            onMake={() => setQuery({ make: "1" })}
            templates={templates}
            link={link}
            onLink={setLink}
            adding={running?.job === "add" && !running.ended}
            error={error}
            onAdd={add}
            onOpen={(id) => {
              const tpl = list.find((x) => x.id === id);
              if (tpl) openTemplate(tpl);
            }}
            onDuplicate={(tpl) =>
              setCopying({
                from: tpl.id,
                name: `${tpl.title} - ${t("copyName")}`,
                build: Boolean(tpl.project),
              })
            }
            onDelete={async (id) => {
              await apiClient.capcutTemplates.delete(id);
              setTemplates((all) => (all ?? []).filter((x) => x.id !== id));
            }}
          />
        ) : (
          <>
            <EditorBar
              template={selected}
              work={selected ? currentWork(selected) : null}
              title={live?.title || tLive("untitled")}
              busy={running !== null}
              onBack={() => openTemplate(null)}
              onRename={async (name) => {
                if (selected) await rename(selected, name);
              }}
              onSave={async () => {
                if (selected) await saveWork(selected);
              }}
              onNewTemplate={() => {
                if (!selected) return;
                const tpl = selected;
                void (async () => {
                  // The copy starts from the last saved version: what is on the page now is saved first.
                  if (!sameWork(currentWork(tpl), savedWork(tpl)))
                    await saveWork(tpl).catch(() => undefined);
                  const versions = await apiClient.capcutTemplates
                    .versions(tpl.id)
                    .catch(() => []);
                  const number = versions[0]?.number ?? 1;
                  setCopying({
                    from: tpl.id,
                    name: `${tpl.title} - ${tPublish("asNewVersion", { number })}`,
                    build: true,
                  });
                })();
              }}
              onBuild={() => {
                if (selected) setNaming(true);
              }}
              sync={sync && sync.id === selected?.id ? sync : null}
              onPull={() => {
                if (!selected) return;
                const tpl = selected;
                void apiClient.capcutTemplates
                  .pullFromCapcut(tpl.id, currentWork(tpl), true)
                  .then((pulled) => {
                    setWork(tpl.id, pulled.work);
                    setNotes((n) => ({
                      ...n,
                      [tpl.id]: pulled.changes.length
                        ? `${t("sync.pulled", { count: pulled.changes.length })} ${pulled.changes.join(" · ")}`
                        : t("sync.nothingNew"),
                    }));
                    setSync({
                      id: tpl.id,
                      syncable: pulled.syncable,
                      waiting: 0,
                      open: pulled.open,
                    });
                  })
                  .catch((err: unknown) => setError(errorMessage(err)));
              }}
              onUpdate={(overwrite) => {
                if (!selected) return;
                const tpl = selected;
                void runJob("update", tpl.id, async () => {
                  const result = await apiClient.capcutTemplates.updateProject(
                    tpl.id,
                    await withCoverImage(tpl, currentWork(tpl)),
                    overwrite,
                  );
                  if (result.work) setWork(tpl.id, result.work);
                  setSync({
                    id: tpl.id,
                    syncable: true,
                    waiting: 0,
                    open: false,
                  });
                  return {
                    template: result.template,
                    note: result.changes?.length
                      ? `${result.note} ${t("sync.pulled", { count: result.changes.length })} ${result.changes.join(" · ")}`
                      : result.note,
                  };
                });
              }}
              onCheck={() => {
                if (!selected) return;
                void runJob("check", selected.id, () =>
                  apiClient.capcutTemplates.exportAndCheck(selected.id),
                );
              }}
              onDelete={async () => {
                if (!selected) return;
                await apiClient.capcutTemplates.delete(selected.id);
                setTemplates((all) =>
                  (all ?? []).filter((x) => x.id !== selected.id),
                );
                openTemplate(null);
              }}
            />
            <AddNameDialog
              link={addingLink}
              onClose={() => setAddingLink(null)}
              onSubmit={(name) => {
                if (addingLink !== null) addNamed(addingLink, name);
              }}
            />
            <NameDialog
              open={naming && Boolean(selected)}
              onOpenChange={setNaming}
              title={t("projectName.title")}
              placeholder={t("projectName.placeholder")}
              submitLabel={t("projectName.submit")}
              initialValue={
                // The name given last time (a typed one, its "(2)" dropped), else the template's title.
                selected?.project &&
                !selected.project.folderName.startsWith("mau_")
                  ? selected.project.folderName.replace(/ \(\d+\)$/, "")
                  : projectNameOf(selected?.title ?? "")
              }
              onSubmit={async (name) => {
                if (!selected) return;
                const tpl = selected;
                if (tpl.project) {
                  // One more CapCut project = one more template in Sunbee (8/12/2026, the user): a copy of this one
                  // from its saved work (what is on the page saved first), opened, with that project as its own —
                  // this template stays in step with its project.
                  if (!sameWork(currentWork(tpl), savedWork(tpl)))
                    await saveWork(tpl);
                  const copy = await apiClient.capcutTemplates.duplicate(
                    tpl.id,
                    name,
                  );
                  setNaming(false);
                  upsert(copy);
                  openTemplate(copy);
                  void runJob("build", copy.id, async () =>
                    apiClient.capcutTemplates.buildProject(copy.id, {
                      ...(await withCoverImage(copy, savedWork(copy))),
                      open: true,
                      name,
                    }),
                  );
                  return;
                }
                const work = currentWork(tpl);
                setNaming(false);
                void runJob("build", tpl.id, async () =>
                  apiClient.capcutTemplates.buildProject(tpl.id, {
                    ...(await withCoverImage(tpl, work)),
                    open: true,
                    name,
                  }),
                );
              }}
            />
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
                {selected ? (
                  <MediaPanel
                    onPick={(fileId) => placeFile(selected, fileId)}
                  />
                ) : null}
                <Viewer
                  cover={
                    coverOpen && selected ? (
                      <CoverScreen
                        key={selected.id}
                        template={selected}
                        work={workOf(selected)}
                        onWork={(work) => setWork(selected.id, work)}
                        pick={coverPick}
                        onPick={setCoverPick}
                      />
                    ) : undefined
                  }
                  key={selected?.id ?? "none"}
                  template={selected}
                  work={selected ? currentWork(selected) : null}
                  video={video}
                  working={running !== null && !running.ended}
                  busy={running !== null}
                  dropError={dropError}
                  onDropMedia={dropMedia}
                  onMakePreview={
                    selected?.made
                      ? async () => {
                          await apiClient.capcutTemplates.auto.exportMp4(
                            selected.made!.buildId,
                          );
                          const fresh = await apiClient.capcutTemplates.list();
                          setTemplates(fresh);
                        }
                      : undefined
                  }
                  onRender={() => {
                    if (!selected) return;
                    const work = currentWork(selected);
                    const tpl = selected;
                    void runJob("render", tpl.id, async () => {
                      const result = await apiClient.capcutTemplates.render(
                        tpl.id,
                        await withCoverImage(tpl, work),
                      );
                      // The project was updated in place: the page takes CapCut's edits it brought in.
                      if (result.work) setWork(tpl.id, result.work);
                      return result;
                    });
                  }}
                />
                {/* Right: the template's details, or the job under way */}
                <aside className="flex min-h-0 shrink-0 flex-col border-t border-[#262626] bg-[#161616] lg:w-[26rem] lg:border-s lg:border-t-0 2xl:w-[30rem]">
                  {running ? (
                    <>
                      <div className={HEAD}>
                        <span className="truncate">
                          {selected?.title || live?.title || tLive("untitled")}
                        </span>
                      </div>
                      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4">
                        <LiveSteps
                          job={running.job}
                          steps={steps}
                          share={shareOf(steps, running.ended, failed)}
                          error={running.error}
                          onClose={finish}
                        />
                      </div>
                    </>
                  ) : selected ? (
                    <TemplateInspector
                      key={selected.id}
                      template={selected}
                      work={workOf(selected)}
                      onWork={(work) => setWork(selected.id, work)}
                      busy={running !== null}
                      note={notes[selected.id] ?? null}
                      versionsKey={versionsKey}
                      tab={inspectorTab}
                      onTab={setInspectorTab}
                      selectedClip={selectedClip}
                      onSelectClip={setSelectedClip}
                      coverPick={coverPick}
                      onCoverPick={setCoverPick}
                      onRename={(name) => rename(selected, name)}
                      onRecheck={async () =>
                        upsert(
                          await apiClient.capcutTemplates.recheckCache(
                            selected.id,
                          ),
                        )
                      }
                    />
                  ) : (
                    <ol className="space-y-3 p-5 text-sm text-[#B5B5B5]">
                      {[t("howStep1"), t("howStep2"), t("howStep3")].map(
                        (step, i) => (
                          <li key={step} className="flex items-center gap-3">
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-xs font-semibold text-white">
                              {i + 1}
                            </span>
                            {step}
                          </li>
                        ),
                      )}
                    </ol>
                  )}
                </aside>
              </div>
              {selected && selected.segments.length > 0 ? (
                <Timeline
                  key={selected.id}
                  template={selected}
                  work={currentWork(selected)}
                  video={video}
                  onWork={(work) => setWork(selected.id, work)}
                  selected={selectedClip}
                  onSelect={selectClip}
                  onAddLine={(ms) => addLine(selected, ms)}
                />
              ) : null}
            </div>

            {running && !failed ? (
              <LiveCursors
                agents={agentsOf(running.job, steps, running.ended)}
                crew={MIN_CREW}
                finale={
                  running.ended
                    ? {
                        text: tLive(`finale.${running.job}`),
                        team: teamOf(running.job),
                        onDone: finish,
                      }
                    : null
                }
              />
            ) : null}
          </>
        )}
        <NameDialog
          open={copying !== null}
          onOpenChange={(open) => {
            if (!open) setCopying(null);
          }}
          title={tPublish("asNewTitle")}
          placeholder={tPublish("asNewPlaceholder")}
          submitLabel={tPublish("asNewSubmit")}
          initialValue={copying?.name ?? ""}
          onSubmit={async (name) => {
            if (!copying) return;
            const copy = await apiClient.capcutTemplates.duplicate(
              copying.from,
              name,
            );
            setCopying(null);
            upsert(copy);
            openTemplate(copy);
            // Its own CapCut project at once (not opened: it is published from the phone or "Đăng làm mẫu");
            // a copy of a template without a project has none either.
            if (copying.build)
              void runJob("build", copy.id, async () =>
                apiClient.capcutTemplates.buildProject(copy.id, {
                  ...(await withCoverImage(copy, savedWork(copy))),
                  open: false,
                  name,
                }),
              );
          }}
        />
      </div>
    </>
  );
}
