import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { useSidebar } from "@/components/ui/sidebar";
import { useTranslations } from "@/i18n";
import { SearchIcon } from "@/icons";
import { useEffect, useRef } from "react";

/**
 * The search field, at the top of the sidebar (it was the header's). ⌘K / Ctrl+K focuses it — opening the sidebar first
 * when it is collapsed; collapsed, it is a search button that does the same.
 */
export default function SidebarSearch({ showContent }: { showContent: boolean }) {
  const t = useTranslations("header");
  const input = useRef<HTMLInputElement>(null);
  const { open, setOpen, isMobile, setOpenMobile } = useSidebar();
  const pending = useRef(false);

  const reveal = () => {
    if (isMobile) setOpenMobile(true);
    else if (!open) setOpen(true);
    pending.current = true;
    // Once it is drawn (the sidebar opening may draw it).
    requestAnimationFrame(() => input.current?.focus());
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        reveal();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  // The sidebar just opened for a search: focus the field it now shows.
  useEffect(() => {
    if (showContent && pending.current) {
      pending.current = false;
      input.current?.focus();
    }
  }, [showContent]);

  if (!showContent)
    return (
      <Button variant="ghost" size="icon" className="mx-auto size-11 text-gray-500 dark:text-gray-400" aria-label={t("searchPlaceholder")} title={`${t("searchPlaceholder")} (⌘K)`} onClick={reveal}>
        <SearchIcon className="size-5" />
      </Button>
    );

  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <InputGroup className="h-10 border-gray-200 bg-transparent dark:border-gray-800 dark:bg-white/3">
        <InputGroupAddon align="inline-start">
          <SearchIcon className="size-4 text-gray-500 dark:text-gray-400" />
        </InputGroupAddon>
        <InputGroupInput
          ref={input}
          type="text"
          placeholder={t("searchPlaceholder")}
          className="text-sm text-gray-800 placeholder:text-gray-400 dark:text-white/90 dark:placeholder:text-white/30"
        />
        <InputGroupAddon align="inline-end">
          <Badge variant="light" color="gray" size="sm" className="gap-0.5 rounded-md border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[11px] text-gray-500 shadow-none dark:border-gray-800 dark:bg-white/3 dark:text-gray-400">
            <span>⌘</span>
            <span>K</span>
          </Badge>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
