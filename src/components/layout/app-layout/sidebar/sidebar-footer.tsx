import ThemeToggleButton from "@/components/shared/header/theme-toggler";
import UserDropdown from "@/components/shared/header/user-dropdown";
import { SidebarFooter } from "@/components/ui/sidebar";
import { cn } from "@/utils";

/** The sidebar's foot: light/dark and the account menu (no notifications: there are none yet). */
export default function AppSidebarFooter({ showContent }: { showContent: boolean }) {
  return (
    <SidebarFooter className={cn("gap-2 border-t border-gray-200 px-4 py-3 dark:border-gray-800", !showContent && "items-center px-2")}>
      <div className={cn("flex items-center gap-2", !showContent && "flex-col")}>
        <ThemeToggleButton />
      </div>
      <UserDropdown compact={!showContent} side={showContent ? "top" : "right"} />
    </SidebarFooter>
  );
}
