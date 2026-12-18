import { useEffect, useState } from "react";
import { Box, Button, Link, TextField, Typography } from "@mui/material";
import { SupportHeartIcon } from "./Icons";
import { TitleBar } from "./TitleBar";
import { ThemeLogo } from "./ThemeLogo";
import { useTheme } from "../context/ThemeContext";
import { resolveThemeConfig } from "../theme/themeUtils";
import { copyToClipboard, getTauriWindow } from "../utils";
import { getSystemDiagnostics } from "../utils/errorReport";
import { logger } from "../utils/logger";
import "./about-window.css";

const repository = "https://github.com/BeetleBot/ActOne-Screenplay";
const supportEmail = "actonesupport@iyal.ink";

function closeAboutWindow() {
  const desktopWindow = "__TAURI_INTERNALS__" in window ? getTauriWindow() : null;
  if (desktopWindow) {
    void desktopWindow.close().catch(error => logger.error("about", "Could not close About ActOne", error));
  } else {
    window.close();
  }
}

function AboutLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} target="_blank" rel="noopener noreferrer" onClick={event => {
      if (!("__TAURI_INTERNALS__" in window)) return;
      event.preventDefault();
      void import("@tauri-apps/plugin-opener").then(({ openUrl }) => openUrl(href))
        .catch(error => logger.error("about", "Could not open About link", error));
    }}>{children}</Link>
  );
}

interface AboutWindowProps {
  diagnosticsReady?: Promise<void>;
}

export function AboutWindow({ diagnosticsReady }: AboutWindowProps) {
  const { theme, customThemes, mode } = useTheme();
  const themeName = resolveThemeConfig(theme, customThemes, mode === "dark").name;
  const version = __APP_VERSION__;
  const channel = __APP_CHANNEL__.trim().replace(/\b[a-z]/gi, character => character.toUpperCase());
  const rawPlatform = navigator.platform;
  const platform = /^Win/i.test(rawPlatform) ? "Windows" : /^Linux/i.test(rawPlatform) ? "Linux" : rawPlatform || "Unknown";
  const [query, setQuery] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [showDependencies, setShowDependencies] = useState(false);

  const search = query.trim().toLowerCase();
  const matches = __ABOUT_DEPENDENCIES__.filter(entry =>
    [entry.label, entry.purpose, entry.name, entry.version].some(value => value.toLowerCase().includes(search)),
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) closeAboutWindow();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function copy(text: string, label: string) {
    const copied = await copyToClipboard(text);
    setCopyStatus(copied ? "Copied " + label + "." : "Could not copy " + label + ".");
  }

  async function copySupportDetails() {
    await diagnosticsReady;
    const diagnostics = getSystemDiagnostics();
    const os = diagnostics.osVersion === "unknown" ? platform : diagnostics.osVersion;
    const details = [
      "ActOne Screenplay " + version + (channel ? " (" + channel + ")" : ""),
      "OS: " + os,
      "Architecture: " + diagnostics.architecture,
    ];
    await copy(details.join("\n"), "support details");
  }

  return (
    <Box className="about-window">
      <TitleBar title="About ActOne" onClose={closeAboutWindow} />
      <main className="about-main">
        {showDependencies ? (
          <section className="about-dependencies" aria-labelledby="about-credits">
            <div className="about-panel-header">
              <h2 id="about-credits">Major dependencies</h2>
              <Button size="small" variant="outlined" onClick={() => setShowDependencies(false)}>
                Close
              </Button>
            </div>
            <TextField placeholder="Search dependencies" value={query} onChange={event => setQuery(event.target.value)}
              size="small" fullWidth slotProps={{ htmlInput: { "aria-label": "Search dependencies" } }} />
            <div className="about-package-list" tabIndex={0} role="region" aria-label="Package results">
              {matches.length === 0 ? <p className="about-empty">No matching packages.</p> : (
                <table>
                  <thead><tr><th scope="col">Library</th><th scope="col">Version</th></tr></thead>
                  <tbody>
                    {matches.map(entry => (
                      <tr key={entry.ecosystem + ":" + entry.name}>
                        <td>
                          <AboutLink href={(entry.ecosystem === "npm" ? "https://www.npmjs.com/package/" : "https://crates.io/crates/") + entry.name}>
                            {entry.label}
                          </AboutLink>
                          <span className="about-package-purpose">{entry.purpose}</span>
                        </td>
                        <td className="about-package-version">{entry.version}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <Typography component="p" className="about-count" role="status">
              {matches.length} {matches.length === 1 ? "dependency" : "dependencies"}
            </Typography>
          </section>
        ) : (
          <>
            <header className="about-brand">
              <span className="about-logo-badge" aria-hidden>
                <ThemeLogo variant="solid" sx={{ width: 28, height: 28 }} />
              </span>
              <div>
                <h1>ActOne <span>Screenplay</span></h1>
              </div>
              <span className="about-version">
                <span>v{version}</span>
                {channel && <span className="about-channel">{channel}</span>}
              </span>
            </header>

            <Button
              size="large"
              variant="contained"
              fullWidth
              className="about-support-btn"
              startIcon={<SupportHeartIcon sx={{ fontSize: 18 }} />}
              onClick={() => {
                if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
                  void import("@tauri-apps/plugin-opener").then(({ openUrl }) => openUrl("https://www.iyal.ink/support"));
                } else {
                  window.open("https://www.iyal.ink/support", "_blank", "noopener,noreferrer");
                }
              }}
              sx={{ textTransform: "none", fontWeight: 600 }}
            >
              Support Us
            </Button>

            <aside className="about-details" aria-label="Product information">
              <section>
                <h2>Build</h2>
                <dl>
                  <dt>Platform</dt><dd>{platform}</dd>
                  <dt>Theme</dt><dd>{themeName}</dd>
                  <dt>License</dt><dd><AboutLink href={repository + "/blob/HEAD/LICENSE"}>GPL-3.0</AboutLink></dd>
                </dl>
                <Button size="small" variant="outlined" onClick={() => void copySupportDetails()}>
                  Copy support details
                </Button>
              </section>
              <section>
                <h2>Resources</h2>
                <div className="about-links">
                  <AboutLink href={repository + "/releases"}>Release notes</AboutLink>
                  <AboutLink href="https://actone.iyal.ink">ActOne website</AboutLink>
                  <AboutLink href={repository}>Source code</AboutLink>
                </div>
                <Button size="small" variant="outlined" onClick={() => void copy(supportEmail, "support email")}>
                  Copy support email
                </Button>
              </section>
              <section>
                <h2>Privacy</h2>
                <p>Your drafts are stored on your device. UrAI can send excerpts to your chosen provider with permission. Crash reports exclude screenplay text.</p>
              </section>
              <Button size="small" variant="outlined" fullWidth onClick={() => setShowDependencies(true)}>
                Major dependencies
              </Button>
            </aside>

            <footer className="about-footer">
              <div><AboutLink href="https://iyal.ink">Iyal</AboutLink><AboutLink href="https://fount.iyal.ink">Fount TUI</AboutLink></div>
              <span role="status">{copyStatus}</span>
            </footer>
          </>
        )}
      </main>
    </Box>
  );
}
