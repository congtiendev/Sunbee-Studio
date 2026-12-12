import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { useEffect, useState } from "react";

/**
 * Names a template before it is read from its link (4/12/2026, the user: "before cloning, pop up a rename"): CapCut's
 * title is read first and put in the field to keep or change (the name it already has when Sunbee has it); an empty
 * field keeps CapCut's title. The name is the template's in Sunbee and its CapCut project's.
 */
export function AddNameDialog({
  link,
  onClose,
  onSubmit,
}: {
  /** The link being added; null = closed. */
  link: string | null;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  return (
    <Dialog open={link !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {/* Mounted per link, so each opening reads its own title. */}
        {link !== null ? (
          <AddNameForm
            key={link}
            link={link}
            onClose={onClose}
            onSubmit={onSubmit}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AddNameForm({
  link,
  onClose,
  onSubmit,
}: {
  link: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const t = useTranslations("capcutTemplates.addName");
  const tCommon = useTranslations("common");
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [reading, setReading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient.capcutTemplates
      .peek(link)
      .then((peek) => {
        if (!active) return;
        setTitle(peek.title);
        // Words typed before the title came are kept: the title only fills an empty field.
        setName((typed) => typed || (peek.name ?? peek.title));
      })
      .catch(
        (err: unknown) =>
          active && setError(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => active && setReading(false));
    return () => {
      active = false;
    };
  }, [link]);

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        // CapCut's own title kept as it is: no name of its own.
        onSubmit(name.trim() === title ? "" : name.trim());
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>{t("hint")}</DialogDescription>
      </DialogHeader>
      <div className="relative">
        <Input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          placeholder={reading ? t("reading") : title || t("placeholder")}
          className="pe-9"
        />
        {reading ? (
          <Spinner className="absolute end-3 top-1/2 size-4 -translate-y-1/2" />
        ) : null}
      </div>
      {title && name.trim() && name.trim() !== title ? (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {t("original", { title })}
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-red-500 dark:text-red-400">{error}</p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit">{t("submit")}</Button>
      </DialogFooter>
    </form>
  );
}
