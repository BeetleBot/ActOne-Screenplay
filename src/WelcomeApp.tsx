import { PluginUpdateNotice } from "./plugins/PluginUpdateNotice";
import { lazy, Suspense, useState } from "react";
import Dialog from "@mui/material/Dialog";
import { UIProvider } from "./context/UIContext";
import { ThemeProvider } from "./context/ThemeContext";
import { CustomModalProvider } from "./context/CustomModalContext";
import { useWindowServices } from "./hooks/useWindowServices";
import { useRecentFiles } from "./hooks/useRecentFiles";
import { WelcomeScreenWindow } from "./components/WelcomeScreen";
import { WindowLoading } from "./components/WindowLoading";
import { ErrorBoundary } from "./components/ErrorBoundary";

const TutorialsWindow = lazy(() => import("./components/TutorialsWindow").then(module => ({ default: module.TutorialsWindow })));

function Welcome() {
  useWindowServices();
  const files = useRecentFiles();
  const [showTutorialsModal, setShowTutorialsModal] = useState(false);
  return (
    <>
      <PluginUpdateNotice />
      <WelcomeScreenWindow files={files} standalone onOpenTutorials={() => setShowTutorialsModal(true)} />
      {showTutorialsModal && (
          <Dialog
            open={showTutorialsModal}
            onClose={() => setShowTutorialsModal(false)}
            maxWidth="md"
            fullWidth
            slotProps={{
              paper: {
                sx: {
                  height: 600,
                  bgcolor: "background.paper",
                  color: "text.primary",
                  border: "1px solid",
                  borderColor: "divider",
                  backgroundImage: "none",
                  display: "flex",
                  flexDirection: "column",
                  overflow: "hidden",
                  borderRadius: '0px',
                }
              }
            }}
          >
            <Suspense fallback={<WindowLoading />}>
              <TutorialsWindow isModal onClose={() => setShowTutorialsModal(false)} />
            </Suspense>
          </Dialog>
      )}
    </>
  );
}

export default function WelcomeApp() {
  return (
    <UIProvider>
      <ThemeProvider>
        <CustomModalProvider>
          <ErrorBoundary name="welcome">
            <Welcome />
          </ErrorBoundary>
        </CustomModalProvider>
      </ThemeProvider>
    </UIProvider>
  );
}
