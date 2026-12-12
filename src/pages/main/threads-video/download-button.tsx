import { useTranslations } from "@/i18n";
import { DownloadIcon } from "@/icons";
import { videoDownloadName, videoDownloadUrl } from "@shared/threads-video";

/** The download of a built Threads video: the MP4 as built, named after its post. */
export function DownloadButton({
  videoId,
  fileId,
  text,
  className,
}: {
  /** The Threads video. */
  videoId: string;
  /** Its last built file. */
  fileId: string;
  /** The post's words (the file is named after them). */
  text: string;
  /** The look of the button. */
  className?: string;
}) {
  const t = useTranslations("threadsVideo.built");
  return (
    <a
      href={videoDownloadUrl(fileId, text, videoId)}
      download={videoDownloadName(text, videoId)}
      title={t("download")}
      aria-label={t("download")}
      className={className}
    >
      <DownloadIcon className="size-4" />
    </a>
  );
}
