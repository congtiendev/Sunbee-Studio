import { useEffect, useMemo, type ComponentType } from "react";
import { isCartoonStyle } from "@shared/code-styles";
import { productImagesProblem } from "@shared/product-images";
import AssetsStep from "./assets";
import ProductPhotosPanel from "./product-photos-panel";
import type { StepComponentProps } from "./registry";
import { useProductPhotos } from "./use-product-photos";
import WorldStep from "./world/world-step";

/**
 * A sales video's product photos, shown above the step's own tools (the step is laid out as for any video): one place for
 * each picture the scenes ask for, to fill by "Thêm ảnh", by dropping an image or a zip on the page's panel or on a place,
 * or by a ChatGPT prompt; "Xoá nền" cuts the background. While photos are missing the studio's "Tiếp theo" stays off
 * (`onBlockNext`). Any other video's step is shown as is.
 */
function ProductPhotosGate({
  Step,
  ...props
}: StepComponentProps & { Step: ComponentType<StepComponentProps> }) {
  const photos = useProductPhotos(props.videoId);
  const { state } = photos;
  const problem = useMemo(
    () =>
      state?.required ? productImagesProblem(state.images, state.plan) : null,
    [state],
  );
  const { onBlockNext } = props;
  useEffect(() => {
    onBlockNext?.(problem);
    return () => onBlockNext?.(null);
  }, [problem, onBlockNext]);

  if (!state?.required) return <Step {...props} />;
  return (
    <div className="space-y-5">
      <ProductPhotosPanel photos={photos} cards />
      <Step {...props} />
    </div>
  );
}

/** Step 2 of an image video (pictures), with the product photos on top for a sales video. */
export function AssetsStepWithPhotos(props: StepComponentProps) {
  return <ProductPhotosGate Step={AssetsStep} {...props} />;
}

/** Step 2 of a code video (the world), with the product photos on top for a sales video. */
export function WorldStepWithPhotos(props: StepComponentProps) {
  // "Hoạt hình" shows the same panel inside its own page (cartoon-step.tsx), with the photo cards in its scene list.
  if (isCartoonStyle(props.codeStyle)) return <WorldStep {...props} />;
  return <ProductPhotosGate Step={WorldStep} {...props} />;
}
