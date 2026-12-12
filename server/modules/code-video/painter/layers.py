"""Cut-out layers for the code video's camera: the same painter script rendered twice with the same seed — once whole,
once without the element — differs only where the element is, so that difference is the element's alpha.

No edge guessing, no AI: the paper's grain is the same in both renders, so it cancels out.
"""
import cv2
import numpy as np


def cut_layer(full: np.ndarray, paper: np.ndarray, threshold: int = 10, grow: int = 2) -> np.ndarray:
    """RGBA of what `full` has that `paper` (the same render without it) has not.

    threshold: the per-pixel channel difference (0-255) that counts as the element.
    grow: pixels the mask is grown by, so a soft painted edge is kept whole.
    """
    if full.shape != paper.shape:
        raise ValueError(f'renders differ in size: {full.shape} vs {paper.shape}')
    rgb = full[..., :3]
    diff = np.abs(rgb.astype(np.int16) - paper[..., :3].astype(np.int16)).max(axis=2)
    mask = (diff > threshold).astype(np.uint8) * 255
    # Close small holes (an inner colour that happens to match the paper), then grow and feather the edge.
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    if grow > 0:
        mask = cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grow + 1, 2 * grow + 1)))
    feathered = cv2.GaussianBlur(mask, (5, 5), 1.0)
    # Feather outwards only: the inside stays fully opaque.
    alpha = np.where(mask == 255, 255, feathered).astype(np.uint8)
    alpha[alpha < 8] = 0
    return np.dstack([rgb, alpha])
