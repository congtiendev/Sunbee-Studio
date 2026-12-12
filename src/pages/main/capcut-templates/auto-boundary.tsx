import { Button } from "@/components/ui/button";
import { getTranslations } from "@/i18n";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { forgetAutoForm } from "./auto-studio";

/**
 * "Tạo template" never goes blank (8/12/2026: a white page the user could not get past, F5 or not): an error while
 * drawing it shows what broke, a way to forget the saved form (the usual cause: a form saved by an older page) and back.
 */
export class AutoBoundary extends Component<
  { children: ReactNode; onBack: () => void },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Tạo template:", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const t = getTranslations("capcutTemplates.auto.crash");
    return (
      <section className="flex min-h-[60vh] flex-1 flex-col items-center justify-center gap-4 bg-[#111113] p-8 text-center">
        <p className="text-base font-semibold text-[#EDEDED]">{t("title")}</p>
        <pre className="max-w-2xl overflow-x-auto rounded-lg bg-red-500/10 px-4 py-3 text-start text-xs whitespace-pre-wrap text-red-400">
          {error.message}
          {error.stack
            ? `\n\n${error.stack.split("\n").slice(1, 6).join("\n")}`
            : ""}
        </pre>
        <div className="flex gap-2">
          <Button
            onClick={() => {
              forgetAutoForm();
              this.setState({ error: null });
            }}
          >
            {t("reset")}
          </Button>
          <Button variant="outline" onClick={this.props.onBack}>
            {t("back")}
          </Button>
        </div>
      </section>
    );
  }
}
