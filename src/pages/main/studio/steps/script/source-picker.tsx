import { useTranslations } from "@/i18n";
import { CategoryChips } from "@/pages/main/library/sound-effects/category-chips";
import { cn } from "@/utils";
import { SCRIPT_SOURCES, type ScriptSourceKey } from "./sources/registry";

/** Where the script comes from: a row of pills, like the sound library's filters. */
export default function ScriptSourcePicker({
  value,
  onChange,
  disabled,
}: {
  value: ScriptSourceKey;
  onChange: (key: ScriptSourceKey) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("videoStudio.script");
  return (
    <div
      className={cn(disabled && "pointer-events-none opacity-60")}
      aria-disabled={disabled}
    >
      <CategoryChips
        value={value}
        onChange={(next) => onChange(next as ScriptSourceKey)}
        items={SCRIPT_SOURCES.map((s) => ({
          value: s.key,
          label: t(s.labelKey),
        }))}
      />
    </div>
  );
}
