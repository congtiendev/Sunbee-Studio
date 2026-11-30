import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { useTranslations } from "@/i18n";
import { MenuTwoIcon, XIcon } from "@/icons";
import { Link } from "react-router";

/**
 * Small screens only: the sidebar is hidden there, so a slim bar keeps the button that opens it and the logo. On wide
 * screens there is no header — search, light/dark, notifications and the account live in the sidebar.
 */
export default function AppHeader() {
  const t = useTranslations("header");
  const { openMobile, toggleSidebar } = useSidebar();

  return (
    <header className="glass-chrome sticky top-0 z-50 flex w-full shrink-0 items-center gap-3 border-b border-gray-200 bg-white px-3 py-2.5 xl:hidden dark:border-gray-800 dark:bg-gray-900">
      <Button variant="outline" size="icon" className="text-gray-500 dark:text-gray-400" onClick={toggleSidebar} aria-label={t("toggleSidebar")}>
        {openMobile ? <XIcon className="size-6" /> : <MenuTwoIcon className="size-auto! rtl:-scale-x-100" />}
      </Button>
      <Link to="/">
        <img className="h-8 w-auto dark:hidden" src="/images/logo/logo.png" alt="Logo" />
        <img className="hidden h-8 w-auto dark:block" src="/images/logo/logo-dark.png" alt="Logo" />
      </Link>
    </header>
  );
}
