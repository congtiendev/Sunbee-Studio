import { Alert, AlertDescription } from "@/components/ui/alert";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { useEffect, useState } from "react";

/** A request no worker has taken for this long means no worker is running (they died with their session). */
const STALL_SECONDS = 120;

/**
 * Says so when AI requests wait in the Claude queue with no worker taking them — overnight 11–12/12/2026 the workers
 * died with their session and the video stood still for hours with nothing on screen.
 */
export default function QueueStall() {
  const t = useTranslations("videoStudio.queueStall");
  const [stall, setStall] = useState<{ pending: number; minutes: number } | null>(null);

  useEffect(() => {
    let active = true;
    const load = () =>
      apiClient.settings
        .aiQueue()
        .then((q) => {
          if (!active) return;
          setStall(
            q.pending > 0 && q.oldestWaitingSeconds >= STALL_SECONDS
              ? { pending: q.pending, minutes: Math.floor(q.oldestWaitingSeconds / 60) }
              : null,
          );
        })
        .catch(() => {});
    void load();
    const timer = window.setInterval(() => void load(), 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  if (!stall) return null;
  return (
    <Alert variant="destructive" className="mb-3">
      <AlertDescription>{t("message", stall)}</AlertDescription>
    </Alert>
  );
}
