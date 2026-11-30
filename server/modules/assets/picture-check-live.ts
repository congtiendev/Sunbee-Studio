import type { PictureCheckLive, PictureCheckLivePicture } from "../../../shared/types.js";

/**
 * The picture check of a video as it runs, for the page to show (`GET /api/assets/picture-check/live`): the scenes the
 * check sends to the AI, which one is being looked at, each picture's verdict as it comes, the characters compared side
 * by side. One check runs per video at a time (`checkPictures`), so the state is kept per video. Nothing here is made
 * up: when nothing runs, nothing shows.
 */
export interface LiveCheck {
  scenes(list: { index: number; pictures: PictureCheckLivePicture[] }[]): void;
  sceneStarted(index: number): void;
  /** A scene's answer: the ids of its pictures found right. */
  sceneDone(index: number, okIds: ReadonlySet<string>): void;
  lookStarted(name: string, pictures: PictureCheckLivePicture[]): void;
  /** A look's answer: the ids of its pictures found to differ. */
  lookDone(name: string, wrongIds: ReadonlySet<string>): void;
  references(): void;
  finish(): void;
}

interface Session {
  startedAt: number;
  finished: boolean;
  phase: PictureCheckLive["phase"];
  scenes: PictureCheckLive["scenes"];
  looks: PictureCheckLive["looks"];
}

const sessions = new Map<string, Session>();
/** A finished check stays this long, so a page that polls late still sees it end. */
const KEEP_MS = 15_000;

export function beginLiveCheck(videoId: string): LiveCheck {
  const s: Session = { startedAt: Date.now(), finished: false, phase: "scenes", scenes: [], looks: [] };
  sessions.set(videoId, s);
  const sceneOf = (index: number) => s.scenes.find((x) => x.index === index);
  return {
    scenes(list) {
      s.scenes = list.map((x) => ({ index: x.index, state: "waiting", pictures: x.pictures }));
    },
    sceneStarted(index) {
      const scene = sceneOf(index);
      if (scene) scene.state = "working";
    },
    sceneDone(index, okIds) {
      const scene = sceneOf(index);
      if (!scene) return;
      scene.state = "done";
      scene.pictures = scene.pictures.map((p) => ({ ...p, ok: okIds.has(p.assetId) }));
    },
    lookStarted(name, pictures) {
      s.phase = "looks";
      s.looks.push({ name, state: "working", pictures, wrong: 0 });
    },
    lookDone(name, wrongIds) {
      const look = [...s.looks].reverse().find((x) => x.name === name && x.state === "working");
      if (!look) return;
      look.state = "done";
      look.pictures = look.pictures.map((p) => ({ ...p, ok: !wrongIds.has(p.assetId) }));
      look.wrong = look.pictures.filter((p) => p.ok === false).length;
    },
    references() {
      s.phase = "references";
    },
    finish() {
      s.finished = true;
      s.phase = "done";
      setTimeout(() => {
        if (sessions.get(videoId) === s) sessions.delete(videoId);
      }, KEEP_MS).unref();
    },
  };
}

/** The check of `videoId` under way, or `{ active: false }`. */
export function liveCheckOf(videoId: string): PictureCheckLive {
  const s = sessions.get(videoId);
  if (!s) return { active: false, phase: "done", scenes: [], looks: [], wrong: 0, ok: 0, elapsedMs: 0 };
  const verdicts = s.scenes.flatMap((x) => x.pictures).map((p) => p.ok);
  return {
    active: !s.finished,
    phase: s.phase,
    scenes: s.scenes,
    looks: s.looks,
    wrong: verdicts.filter((v) => v === false).length + s.looks.reduce((sum, l) => sum + l.wrong, 0),
    ok: verdicts.filter((v) => v === true).length,
    elapsedMs: Date.now() - s.startedAt,
  };
}
