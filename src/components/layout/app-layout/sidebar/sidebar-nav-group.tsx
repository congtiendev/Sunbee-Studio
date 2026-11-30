import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
} from "@/components/ui/sidebar";
import { useTranslations } from "@/i18n";
import SidebarMenuItem from "@/components/layout/app-layout/sidebar/sidebar-menu-item";
import type {
  NavSection,
  OpenSubmenu,
} from "@/components/layout/app-layout/sidebar/types";

interface SidebarNavGroupProps {
  section: NavSection;
  openSubmenu: OpenSubmenu | null;
  showContent: boolean;
  pathname: string;
  /** The first group of the bar: no rule above it when collapsed. */
  first?: boolean;
  onToggleSubmenu: (section: string, index: number) => void;
}

export default function SidebarNavGroup({
  section,
  openSubmenu,
  showContent,
  pathname,
  first = false,
  onToggleSubmenu,
}: SidebarNavGroupProps) {
  const t = useTranslations("sidebar");

  return (
    <SidebarGroup className="p-0">
      {showContent ? (
        <SidebarGroupLabel className="mb-4 flex h-auto justify-start p-0 text-xs leading-5 text-gray-400 uppercase">
          {t(`groups.${section.key}`)}
        </SidebarGroupLabel>
      ) : (
        // Collapsed: a thin rule between groups (the "…" label took a whole row of the narrow bar).
        !first && <div className="mx-auto mb-3 h-px w-6 bg-gray-200 dark:bg-gray-800" aria-hidden />
      )}
      <SidebarMenu className="gap-1">
        {section.items.map((nav, index) => (
          <SidebarMenuItem
            key={nav.key}
            nav={nav}
            isOpen={
              openSubmenu?.section === section.key &&
              openSubmenu.index === index
            }
            showContent={showContent}
            pathname={pathname}
            onToggle={() => onToggleSubmenu(section.key, index)}
          />
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}
