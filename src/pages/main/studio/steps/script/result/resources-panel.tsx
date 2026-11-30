import { useTranslations } from "@/i18n";
import type { ScriptResources } from "@shared/types";

const LABEL =
  "text-[11px] font-medium tracking-wide text-gray-400 uppercase dark:text-gray-500";
const VALUE =
  "mt-1 text-sm leading-relaxed break-words text-gray-800 dark:text-white/90";

export default function ResourcesPanel({
  resources,
}: {
  resources: ScriptResources;
}) {
  const t = useTranslations("videoStudio.script");
  const rows: [label: string, value: string | number][] = [
    [t("shotCount"), resources.shotCount],
    [t("voiceover"), resources.voiceover],
    [t("music"), resources.music],
    [t("images"), resources.images.join(", ")],
    [t("notes"), resources.notes],
  ];

  return (
    <dl className="grid gap-4 rounded-2xl bg-gray-50 p-4 sm:grid-cols-2 dark:bg-white/[0.04]">
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className={LABEL}>{label}</dt>
          <dd className={VALUE}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
