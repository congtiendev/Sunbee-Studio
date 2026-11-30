import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTranslations } from "@/i18n";
import { BY_GENRE, NO_TEMPLATE, type ScriptStepState } from "./use-script-step";

/** Picks the type "editing" skill (shot/cut/pacing methodology) applied when breaking the script into scenes — independent of the writing skill. */
export default function EditingSkillSelect({
  step,
  className,
}: {
  step: ScriptStepState;
  className?: string;
}) {
  const t = useTranslations("videoStudio.script");
  if (step.editingStyleTemplates.length === 0) return null;
  // "By genre" is offered where the step knows the video's genre.
  const byGenre = "genreEditingSkill" in step;
  const genreSkill = step.genreEditingSkill ?? null;
  const byGenreLabel = genreSkill
    ? t("skillByGenre", { name: genreSkill.name })
    : t("skillByGenreMissing");

  return (
    <Field className={className}>
      <FieldLabel>{t("editingStyleTemplateLabel")}</FieldLabel>
      <Select
        value={step.selectedEditingStyleId}
        onValueChange={(value) =>
          step.setSelectedEditingStyleId(value as string)
        }
      >
        <SelectTrigger>
          <SelectValue placeholder={t("editingStyleTemplatePlaceholder")}>
            {() =>
              step.selectedEditingStyleId === BY_GENRE
                ? byGenreLabel
                : step.selectedEditingStyleId === NO_TEMPLATE
                  ? t("editingStyleTemplateNone")
                  : (step.editingStyleTemplates.find(
                      (tpl) => tpl.id === step.selectedEditingStyleId,
                    )?.name ?? t("editingStyleTemplatePlaceholder"))
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {byGenre && <SelectItem value={BY_GENRE}>{byGenreLabel}</SelectItem>}
          <SelectItem value={NO_TEMPLATE}>
            {t("editingStyleTemplateNone")}
          </SelectItem>
          {step.editingStyleTemplates.map((template) => (
            <SelectItem key={template.id} value={template.id}>
              {template.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldDescription>{t("editingStyleTemplateHint")}</FieldDescription>
    </Field>
  );
}
