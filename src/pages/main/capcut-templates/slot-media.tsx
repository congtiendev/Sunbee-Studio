import { useState } from "react";

/** A slot's pick: shown as a picture, or as a video when it is a clip (the file id alone doesn't say which). */
export function SlotMedia({
  fileId,
  alt,
  playing = false,
}: {
  fileId: string;
  alt: string;
  /** Play a video pick (muted, looping) instead of showing its first frame. */
  playing?: boolean;
}) {
  const [video, setVideo] = useState<string | null>(null);
  return video === fileId ? (
    <video
      src={playing ? `/api/files/${fileId}` : `/api/files/${fileId}#t=0.5`}
      muted
      autoPlay={playing}
      loop={playing}
      playsInline
      preload="metadata"
      className="size-full object-cover"
    />
  ) : (
    <img
      src={`/api/files/${fileId}`}
      alt={alt}
      onError={() => setVideo(fileId)}
      className="size-full object-cover"
    />
  );
}
