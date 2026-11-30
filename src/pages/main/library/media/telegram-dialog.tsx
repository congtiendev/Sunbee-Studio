import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { useEffect, useState } from "react";

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/**
 * "Nhập sticker Telegram": paste a sticker pack's link and it comes into the library, each sticker tagged `meme-ghep`
 * (a meme to lay over a video). The first time it needs a bot token from @BotFather; the app keeps it after that.
 */
export function TelegramDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const t = useTranslations("videoStudio.library.telegram");
  const [link, setLink] = useState("");
  const [token, setToken] = useState("");
  const [hasToken, setHasToken] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDone(null);
    apiClient.assets.library.telegramStatus().then(
      (s) => setHasToken(s.hasToken),
      () => setHasToken(false),
    );
  }, [open]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const r = await apiClient.assets.library.importTelegram(
        link,
        token || undefined,
      );
      setDone(
        t("done", {
          title: r.title,
          added: r.added,
          kept: r.kept,
          skipped: r.skipped,
          failed: r.failed,
        }),
      );
      setHasToken(true);
      setToken("");
      setLink("");
      onImported();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor="tg-link">{t("link")}</FieldLabel>
            <Input
              id="tg-link"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://t.me/addstickers/TênBộ"
            />
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t("linkHint")}
            </p>
          </Field>
          <Field>
            <FieldLabel htmlFor="tg-token">{t("token")}</FieldLabel>
            <Input
              id="tg-token"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={hasToken ? t("tokenKept") : "123456:ABC…"}
            />
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {hasToken ? t("tokenKeptHint") : t("tokenHint")}
            </p>
          </Field>
          {error && (
            <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
          )}
          {done && (
            <p className="text-sm text-green-600 dark:text-green-400">{done}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("close")}
          </Button>
          <Button
            disabled={busy || !link.trim() || (!hasToken && !token.trim())}
            onClick={() => void submit()}
          >
            {busy && <Spinner />}
            {busy ? t("importing") : t("import")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
