import { useCapcutSupport } from "@/hooks/use-capcut-support";
import { useTranslations } from "@/i18n";
import type { EditorWords } from "@shared/swarm-editor";
import { useMemo } from "react";
import type { EditorLabels } from "./editor-stage";

type Translate = ReturnType<typeof useTranslations>;

const STAGE_KEYS = ["voice", "pictures", "labels", "layers", "motion", "sounds", "music", "ambience", "levels", "text", "review", "export"] as const;

/** The editor's words (`agentEditor` messages), with the project's name in the title bar. */
export function useEditorLabels(project: string): EditorLabels {
  const capcut = useCapcutSupport() === true;
  const t = useTranslations("agentEditor");
  // The video in the bin, the monitor and the timeline: its version ("V3-…" → "V3"), else the start of its name.
  const short = /^(V\d+)\b/i.exec(project.trim())?.[1] ?? (project.length > 18 ? `${project.slice(0, 16).trim()}…` : project);
  return useMemo(
    () => ({
      workspaces: [t("wsImport"), t("wsEdit"), t("wsExport")],
      project,
      edited: t("edited"),
      export: t("export"),
      exported: capcut ? t("exported") : "",
      buildDone: t("buildDone"),
      agents: t("agents"),
      binTabs: [t("binTab", { name: short }), t("effectsTab"), t("librariesTab")],
      binPath: t("binPath", { name: short }),
      binSelected: t("binSelected"),
      sceneNames: [1, 2, 3, 4, 5, 6].map((n) => t("sceneName", { n })),
      characters: [t("character1"), t("character2")],
      titleCard: t("titleCard"),
      audio: [t("sound1"), t("sound2"), t("music"), t("ambience")],
      programTabs: [t("sourceTab"), t("programTab", { name: short })],
      fit: t("fit"),
      full: t("full"),
      sideTabs: [t("sideProgress"), t("sideControls")],
      progressTitle: t("progressTitle"),
      working: t("working"),
      stages: Object.fromEntries(STAGE_KEYS.map((k) => [k, t(k === "export" && !capcut ? "stage.exportCodeOnly" : `stage.${k}`)])),
      tracks: {
        subtitle: t("track.subtitle"),
        text: t("track.text"),
        layer: t("track.layer"),
        video: t("track.video"),
        voice: t("track.voice"),
        sfx: t("track.sfx"),
        music: t("track.music"),
        ambience: t("track.ambience"),
      },
      done: t("done"),
      controls: {
        title: t("controls.title"),
        position: t("controls.position"),
        scale: t("controls.scale"),
        volume: t("controls.volume"),
        none: t("controls.none"),
      },
      timelineTab: t("timelineTab", { name: short }),
    }),
    [t, project, short, capcut],
  );
}

/** The sample words the team builds with (titles, subtitles, clip names), from `agentEditor` messages. */
export function editorWords(t: Translate, own?: { titles?: string[]; subtitles?: string[] }): EditorWords {
  return {
    titles: own?.titles?.length ? own.titles : [t("title1"), t("title2")],
    subtitles: own?.subtitles?.length ? own.subtitles : [t("sub1"), t("sub2"), t("sub3"), t("sub4"), t("sub5")],
    picture: t("picture"),
    character: t("character"),
    voice: t("voice"),
    music: t("music"),
    ambience: t("ambience"),
    sounds: [t("sound1"), t("sound2")],
    tags: [t("tag1"), t("tag2"), t("tag3")],
    // Templates the live view fills in ({scene}, {shot}, {shots} kept as written).
    frameArranging: t("frameArranging", { scene: "{scene}", shot: "{shot}", shots: "{shots}" }),
    frameDone: t("frameDone", { scene: "{scene}", shot: "{shot}", shots: "{shots}" }),
  };
}
