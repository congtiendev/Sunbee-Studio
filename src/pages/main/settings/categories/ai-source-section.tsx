import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { CheckIcon, CopyIcon } from "@/icons";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import type { AiSource } from "@shared/types";
import { useEffect, useState } from "react";

/** What to type in Claude Desktop to have it answer Sunbee's waiting AI requests. */
const DESKTOP_PROMPT =
  "Xử lý hàng đợi Sunbee: gọi sunbee_ai_next_task, làm đúng việc được giao rồi nộp bằng sunbee_ai_submit, lặp lại cho đến khi hàng đợi trống.";

/**
 * Who answers the AI calls: the vendors' APIs (costs credit) or Claude Desktop through the MCP queue (no API call).
 * The API is off by default.
 */
export default function AiSourceSection() {
  const t = useTranslations("settings.aiSource");

  const [source, setSource] = useState<AiSource>("desktop");
  const [mcpEnabled, setMcpEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queue, setQueue] = useState<{
    pending: number;
    claimed: number;
    doneToday: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    apiClient.settings
      .get()
      .then((settings) => {
        if (!active) return;
        setSource(settings.aiSource ?? "desktop");
        setMcpEnabled(settings.mcpEnabled ?? false);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // The queue's counts, while Claude Desktop is the one answering.
  useEffect(() => {
    if (source === "api") return;
    let active = true;
    const load = () =>
      apiClient.settings
        .aiQueue()
        .then((counts) => {
          if (active) setQueue(counts);
        })
        .catch(() => {});
    void load();
    const timer = window.setInterval(() => void load(), 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [source]);

  const handleSelect = async (next: AiSource) => {
    setSaving(true);
    setError(null);
    try {
      await apiClient.settings.set({ aiSource: next });
      setSource(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(DESKTOP_PROMPT);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy text: ", err);
    }
  };

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <RadioGroup
          value={source}
          disabled={loading || saving}
          onValueChange={(value) => void handleSelect(value as AiSource)}
        >
          {(["desktop", "mixed", "api"] as const).map((option) => (
            <Label key={option} className="flex cursor-pointer items-start gap-2.5">
              <RadioGroupItem value={option} className="mt-0.5" />
              <span>
                <span className="block font-medium">{t(`options.${option}.title`)}</span>
                <span className="block text-sm font-normal text-gray-500 dark:text-gray-400">
                  {t(`options.${option}.hint`)}
                </span>
              </span>
            </Label>
          ))}
          {saving && <Spinner />}
        </RadioGroup>

        {source === "api" ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("apiHint")}
          </p>
        ) : (
          <>
            {!mcpEnabled && !loading && (
              <Alert variant="destructive">
                <AlertDescription>{t("needMcp")}</AlertDescription>
              </Alert>
            )}
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t("desktopHint")}
            </p>
            <div className="flex items-start gap-2">
              <pre className="font-mono flex-1 overflow-x-auto rounded-lg bg-gray-50 p-3 text-xs whitespace-pre-wrap text-gray-700 dark:bg-white/5 dark:text-gray-300">
                {DESKTOP_PROMPT}
              </pre>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-white/5"
              >
                {copied ? (
                  <CheckIcon className="size-4 text-green-500" />
                ) : (
                  <CopyIcon className="size-4 text-gray-500 dark:text-gray-400" />
                )}
                <span>{copied ? t("copied") : t("copy")}</span>
              </button>
            </div>
            {queue && (
              <p className="text-sm text-gray-700 dark:text-gray-300">
                {t("queue", {
                  pending: queue.pending,
                  claimed: queue.claimed,
                  done: queue.doneToday,
                })}
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
