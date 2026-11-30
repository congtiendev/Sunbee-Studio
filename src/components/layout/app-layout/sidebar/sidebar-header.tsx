import { Button } from "@/components/ui/button";
import { SidebarHeader, useSidebar } from "@/components/ui/sidebar";
import { useTranslations } from "@/i18n";
import { MenuTwoIcon, XIcon } from "@/icons";
import { cn } from "@/utils";
import { Link } from "react-router";
import SidebarSearch from "@/components/layout/app-layout/sidebar/sidebar-search";

interface AppSidebarHeaderProps {
  showContent: boolean;
}

/** The sidebar's top: the logo, the button that folds the sidebar (it was the header's), and the search. */
export default function AppSidebarHeader({ showContent }: AppSidebarHeaderProps) {
  const t = useTranslations("header");
  const { toggleSidebar, isMobile } = useSidebar();
  const toggle = (
    <Button variant="ghost" size="icon" className="size-9 shrink-0 text-gray-500 dark:text-gray-400" onClick={toggleSidebar} aria-label={t("toggleSidebar")} title={t("toggleSidebar")}>
      {isMobile ? <XIcon className="size-5" /> : <MenuTwoIcon className="size-auto! rtl:-scale-x-100" />}
    </Button>
  );
  return (
    <SidebarHeader className={cn("gap-4 px-5 pt-6 pb-3", !showContent && "items-center px-3")}>
      <div className={cn("flex items-center", showContent ? "justify-between gap-2" : "flex-col gap-3")}>
        <Link to="/" className="shrink-0">
          {showContent ? (
            <>
              <img className="h-10 w-auto dark:hidden" src="/images/logo/logo.png" alt="Logo" />
              <img className="hidden h-10 w-auto dark:block" src="/images/logo/logo-dark.png" alt="Logo" />
            </>
          ) : (
            <img src="/images/logo/logo-icon.png" alt="Logo" className="size-8" />
          )}
        </Link>
        {toggle}
      </div>
      <SidebarSearch showContent={showContent} />
    </SidebarHeader>
  );
}
