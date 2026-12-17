import { useMemo } from "react";
import { LiveCursors, crewSize, type LiveAgent } from "./steps/script/live-cursors";

/** The job one run is: named for it in English (the cursor's tag), its colour in the team, and the thing it stands on. */
export interface RunJob {
  id: string;
  name: string;
  member: number;
  /** CSS selectors inside the run's view: the first that exists is where the cursor stands. */
  targets: string[];
}

/**
 * The agent cursors of a button's run (reading voices, packaging, exporting…): they are only here while `running`, each
 * one stands on the thing its job works on, and the team never shows fewer cursors than the activity deserves
 * (`units` = how much there is to do). Put it as the last child of an element that is `relative` (or a dialog's content).
 */
export function RunCursors({ running, jobs, units = 3 }: { running: boolean; jobs: RunJob[]; units?: number }) {
  const agents = useMemo<LiveAgent[]>(
    () => (running ? jobs.map((job) => ({ ...job, roam: ["[data-run]", "button", "h3", "p"] })) : []),
    [running, jobs],
  );
  return <LiveCursors agents={agents} crew={crewSize(units, 2)} finale={null} />;
}
