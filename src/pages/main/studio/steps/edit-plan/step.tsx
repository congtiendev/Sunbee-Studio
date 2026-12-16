import FilmEditStep from "../film-edit";
import type { StepComponentProps } from "../registry";
import EditPlanStep from "./index";

/** The "editPlan" step: an image video is built here; a code video's finished film is edited here ("Dựng"). */
export default function BuildStep(props: StepComponentProps) {
  return props.videoFormat === "code" ? <FilmEditStep {...props} /> : <EditPlanStep {...props} />;
}
