import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { CheckIcon, ThreadsIcon } from "@/icons";
import { apiClient } from "@/lib/api-client";
import type { ThreadsConnection } from "@shared/threads-video";
import { useEffect, useState } from "react";

const POLL_MS = 2500;

const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

/**
 * What both views do with the connection: look again every few seconds while the sign-in window is open or the
 * browser is busy, and run the buttons (sign in, close the window, check, forget).
 */
function useConnectionActions(
  connection: ThreadsConnection,
  onChange: (connection: ThreadsConnection) => void,
) {
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const polling = connection.loginWindowOpen || connection.busy;
  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(() => {
      apiClient.threadsVideo.connection.get().then(onChange, () => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [polling, onChange]);

  const run = async (
    label: string,
    action: () => Promise<ThreadsConnection>,
  ) => {
    setWorking(label);
    setError(null);
    try {
      onChange(await action());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(null);
    }
  };
  return { working, error, run, api: apiClient.threadsVideo.connection };
}

/** The Threads mark on a black tile (white tile in the dark theme), the way the app icon looks. */
function ThreadsTile({ className }: { className?: string }) {
  return (
    <div
      className={
        "grid shrink-0 place-items-center bg-black text-white dark:bg-white dark:text-black " +
        (className ?? "")
      }
    >
      <ThreadsIcon className="size-[58%]" />
    </div>
  );
}

/**
 * The first screen: nothing else on the page works before Threads is signed in. A Chrome window opens for the sign-in
 * (the user types their password there), and this screen waits for it.
 */
export function LoginGate({
  connection,
  onChange,
}: {
  connection: ThreadsConnection;
  onChange: (connection: ThreadsConnection) => void;
}) {
  const t = useTranslations("threadsVideo.connection");
  const { working, error, run, api } = useConnectionActions(
    connection,
    onChange,
  );
  const idle = working === null;

  return (
    <Card className="mx-auto w-full max-w-xl items-center gap-6 py-10 text-center sm:py-12">
      <ThreadsTile className="size-20 rounded-[1.4rem] shadow-theme-lg" />
      <div className="flex flex-col gap-2">
        <h2 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          {t("gateTitle")}
        </h2>
        <p className="mx-auto max-w-md text-sm text-gray-500 dark:text-gray-400">
          {t("gateIntro")}
        </p>
      </div>

      {!connection.browserFound ? (
        <p className="max-w-md rounded-lg bg-red-50 p-3 text-sm text-red-600 dark:bg-red-500/10 dark:text-red-400">
          {t("noBrowser")}
        </p>
      ) : (
        <>
          <ol className="flex w-full max-w-md flex-col gap-3 text-start">
            {(["step1", "step2", "step3"] as const).map((key, i) => (
              <li key={key} className="flex items-start gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-gray-100 text-xs font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-300">
                  {i + 1}
                </span>
                <span className="text-sm text-gray-600 dark:text-gray-300">
                  {t(key)}
                </span>
              </li>
            ))}
          </ol>

          {connection.loginWindowOpen ? (
            <div className="flex w-full max-w-md flex-col items-center gap-3">
              <div className="flex w-full items-start gap-2 rounded-lg bg-brand-50 p-3 text-start text-sm text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
                <Spinner className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium">{t("loginOpen")}</p>
                  <p className="text-xs opacity-80">{t("loginOpenHint")}</p>
                </div>
              </div>
              <Button
                variant="outline"
                disabled={!idle}
                onClick={() => void run("cancel", api.cancel)}
              >
                {t("cancel")}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <Button
                size="lg"
                disabled={!idle || connection.busy}
                onClick={() => void run("login", api.login)}
              >
                {working === "login" ? <Spinner /> : <ThreadsIcon />}
                {t("login")}
              </Button>
              {connection.busy && (
                <p className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                  <Spinner />
                  {t("busy", { what: connection.busyWith ?? "" })}
                </p>
              )}
              <Button
                variant="ghost"
                size="xs"
                disabled={!idle || connection.busy}
                onClick={() => void run("check", api.check)}
              >
                {working === "check" && <Spinner />}
                {t("check")}
              </Button>
            </div>
          )}
        </>
      )}
      {error && (
        <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
      )}
    </Card>
  );
}

/** The account the app is signed in as: picture, name, @username, followers, and the buttons to check or forget it. */
export function AccountBar({
  connection,
  onChange,
}: {
  connection: ThreadsConnection;
  onChange: (connection: ThreadsConnection) => void;
}) {
  const t = useTranslations("threadsVideo.connection");
  const { working, error, run, api } = useConnectionActions(
    connection,
    onChange,
  );
  const [confirmForget, setConfirmForget] = useState(false);
  const idle = working === null && !connection.busy;
  const account = connection.account;

  return (
    <Card size="sm" className="gap-3">
      <div className="flex flex-wrap items-center gap-4">
        {account?.avatarDataUrl ? (
          <img
            src={account.avatarDataUrl}
            alt=""
            className="size-14 shrink-0 rounded-full object-cover ring-2 ring-gray-200 dark:ring-gray-700"
          />
        ) : (
          <ThreadsTile className="size-14 rounded-full" />
        )}
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-base font-semibold text-gray-800 dark:text-white/90">
              {account?.displayName ?? account?.username ?? t("title")}
            </span>
            <Badge variant="light" color="success" size="sm">
              <CheckIcon />
              {t("signedIn")}
            </Badge>
          </div>
          {account ? (
            <span className="text-sm text-gray-500 dark:text-gray-400">
              @{account.username}
              {account.followers && (
                <>
                  {" · "}
                  {t("followers", { count: account.followers })}
                </>
              )}
            </span>
          ) : (
            <span className="text-sm text-gray-500 dark:text-gray-400">
              {t("accountUnknown")}
            </span>
          )}
          <span className="flex flex-wrap items-center gap-x-3 text-xs text-gray-400 dark:text-gray-500">
            {connection.browserName && (
              <span>{t("browser", { name: connection.browserName })}</span>
            )}
            {connection.checkedAt && (
              <span>
                {t("checkedAt", {
                  time: new Date(connection.checkedAt).toLocaleString(),
                })}
              </span>
            )}
          </span>
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {connection.busy && (
            <span className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              <Spinner />
              {t("busy", { what: connection.busyWith ?? "" })}
            </span>
          )}
          <Button
            size="xs"
            variant="outline"
            disabled={!idle}
            onClick={() => void run("check", api.check)}
          >
            {working === "check" && <Spinner />}
            {t("check")}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={!idle}
            onClick={() => setConfirmForget(true)}
          >
            {t("forget")}
          </Button>
        </div>
      </div>
      {error && (
        <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
      )}
      <ConfirmDialog
        open={confirmForget}
        onOpenChange={setConfirmForget}
        title={t("forgetTitle")}
        description={t("forgetDescription")}
        confirmLabel={t("forget")}
        onConfirm={async () => onChange(await api.forget())}
      />
    </Card>
  );
}
