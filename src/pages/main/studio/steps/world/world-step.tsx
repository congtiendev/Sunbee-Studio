import { isCartoonStyle, isPaperStyle } from "@shared/code-styles";
import type { StepComponentProps } from "../registry";
import CartoonStep from "./cartoon-step";
import Drawings from ".";
import PaperStep from "./paper-step";

/**
 * Step 2 of a code video, by its drawing style: pop-up paper is filmed scene by scene; "Hoạt hình" is drawn scene by
 * scene by the drawing kit, its scenes shown in the drawings view; any other style shows its drawings.
 */
export default function WorldStep(props: StepComponentProps) {
  if (isPaperStyle(props.codeStyle)) return <PaperStep {...props} />;
  if (isCartoonStyle(props.codeStyle)) return <CartoonStep {...props} />;
  return <Drawings {...props} />;
}
