import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatClock } from "@/pages/main/studio/steps/script/format-clock";
import { cleanCardText, type ThreadsBuiltVideo } from "@shared/threads-video";
import { DownloadButton } from "./download-button";
import { GlassVideoPlayer } from "./glass-video-player";
import { IPhoneFrame } from "@/components/shared/iphone-frame";
import { Avatar } from "./post-card";

/** The iPhone mockup's own height in CSS pixels (288 wide, 389:800). */
const PHONE_HEIGHT = 592 + 24;
/** The phone grows up to this much, as far as the window lets it (the name and the download sit under it). */
const MAX_ZOOM = 1.3;
const ROOM_BELOW = 150;

/**
 * A built video played in a modal, on an iPhone the way it will be watched: the 9:16 picture on the phone's screen,
 * whose post it is and a download under it — nothing else, so watching it is one click and Esc.
 */
export function BuiltVideoDialog({
  video,
  onClose,
}: {
  video: ThreadsBuiltVideo;
  onClose: () => void;
}) {
  const url = `/api/files/${video.result.fileId}`;
  const zoom = Math.max(
    0.6,
    Math.min(MAX_ZOOM, (window.innerHeight - ROOM_BELOW) / PHONE_HEIGHT),
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-auto max-w-[calc(100%-2rem)] justify-items-center gap-2 border-none bg-transparent p-0 shadow-none sm:max-w-none dark:bg-transparent [&>[data-slot=dialog-close]]:-inset-e-12 [&>[data-slot=dialog-close]]:top-0 [&>[data-slot=dialog-close]]:bg-white/10 [&>[data-slot=dialog-close]]:text-white">
        <div style={{ zoom }}>
          <IPhoneFrame className="pb-2">
            <GlassVideoPlayer key={url} src={url} />
          </IPhoneFrame>
        </div>
        <div
          className="flex w-full items-center gap-2"
          style={{ maxWidth: 288 * zoom }}
        >
          <Avatar
            username={video.username}
            src={video.avatarUrl}
            className="size-7 shrink-0 text-[10px]"
          />
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-[13px] font-semibold text-[#F2F2F2]">
              @{video.username}
            </DialogTitle>
            <DialogDescription className="truncate text-[11px] text-[#9A9A9A]">
              {formatClock(Math.round(video.result.durationSeconds))} ·{" "}
              {cleanCardText(video.text).replace(/\s*\n\s*/g, " ")}
            </DialogDescription>
          </div>
          <DownloadButton
            videoId={video.videoId}
            fileId={video.result.fileId}
            text={video.text}
            className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-gray-200 transition-colors hover:bg-white/20 hover:text-white"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
