import { useTranslations } from "@/i18n";
import { DownloadIcon, type IconProps } from "@/icons";
import type { ComponentType } from "react";

/**
 * Body for a step that has a module but no implementation yet — the library's empty state: a
 * soft gradient tile with the step's icon, and one line saying it's coming.
 */
export default function ComingSoonStep({ Icon = DownloadIcon }: { Icon?: ComponentType<IconProps> }) {
  const t = useTranslations("videoStudio");
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl bg-gray-50 px-4 py-14 text-center dark:bg-white/[0.04]">
      <span className="flex size-14 items-center justify-center rounded-xl bg-linear-to-br from-brand-400 to-brand-600 text-white opacity-80 shadow-theme-xs">
        <Icon className="size-6" />
      </span>
      <p className="text-sm text-gray-500 dark:text-gray-400">{t("comingSoon")}</p>
    </div>
  );
}
