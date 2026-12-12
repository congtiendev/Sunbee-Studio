import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, StyleProvider, ThemeProvider } from "@/contexts";
import { I18nProvider } from "@/i18n";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import { BrowserRouter } from "react-router";
import App from "@/App.tsx";
import { installSoundFocus } from "@/lib/sound-focus";
import "@/index.css";

installSoundFocus();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <StyleProvider>
          <HelmetProvider>
            <I18nProvider>
              <TooltipProvider>
                <AuthProvider>
                  <App />
                </AuthProvider>
              </TooltipProvider>
            </I18nProvider>
          </HelmetProvider>
        </StyleProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
);
