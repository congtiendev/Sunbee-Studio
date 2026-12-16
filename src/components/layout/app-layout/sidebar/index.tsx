import { useCapcutSupport } from "@/hooks/use-capcut-support";
import { Sidebar, SidebarContent, useSidebar } from "@/components/ui/sidebar";
import { useAuth } from "@/contexts";
import { useState } from "react";
import { useLocation } from "react-router";
import { cn } from "@/utils";
import { navSections } from "@/components/layout/app-layout/sidebar/data";
import AppSidebarHeader from "@/components/layout/app-layout/sidebar/sidebar-header";
import AppSidebarFooter from "@/components/layout/app-layout/sidebar/sidebar-footer";
import SidebarNavGroup from "@/components/layout/app-layout/sidebar/sidebar-nav-group";
import {
  isNavPathActive,
  type NavSection,
  type OpenSubmenu,
} from "@/components/layout/app-layout/sidebar/types";

/** The sections this user can see: admin-only and unsupported items dropped, then empty sections. */
function visibleSections(isAdmin: boolean, capcut: boolean): NavSection[] {
  return navSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => (isAdmin || !item.adminOnly) && (capcut || !item.needsCapcut)),
    }))
    .filter((section) => section.items.length > 0);
}

function findOpenSubmenu(
  sections: NavSection[],
  pathname: string,
): OpenSubmenu | null {
  for (const section of sections) {
    const index = section.items.findIndex((nav) =>
      nav.subItems?.some((subItem) => isNavPathActive(subItem, pathname)),
    );
    if (index !== -1) return { section: section.key, index };
  }
  return null;
}

export default function AppSidebar() {
  const { open, isMobile } = useSidebar();
  const { pathname } = useLocation();
  const { user } = useAuth();

  const showContent = open || isMobile;
  const capcut = useCapcutSupport() === true;
  const sections = visibleSections(user?.role === "admin", capcut);

  const [openSubmenu, setOpenSubmenu] = useState<OpenSubmenu | null>(() =>
    findOpenSubmenu(sections, pathname),
  );

  const [prevPathname, setPrevPathname] = useState(pathname);
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setOpenSubmenu(findOpenSubmenu(sections, pathname));
  }

  const handleSubmenuToggle = (section: string, index: number) => {
    setOpenSubmenu((prev) =>
      prev && prev.section === section && prev.index === index
        ? null
        : { section, index },
    );
  };

  return (
    <Sidebar side="left" collapsible="icon">
      <AppSidebarHeader showContent={showContent} />

      <SidebarContent className="overflow-y-auto px-5 duration-300 ease-linear">
        <nav className="mb-6">
          <div className={cn("flex flex-col", showContent ? "gap-4" : "gap-3")}>
            {sections.map((section, i) => (
              <SidebarNavGroup
                key={section.key}
                section={section}
                first={i === 0}
                openSubmenu={openSubmenu}
                showContent={showContent}
                pathname={pathname}
                onToggleSubmenu={handleSubmenuToggle}
              />
            ))}
          </div>
        </nav>
      </SidebarContent>
      <AppSidebarFooter showContent={showContent} />
    </Sidebar>
  );
}
