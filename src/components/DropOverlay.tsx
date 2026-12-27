import { FolderOpenIcon, DescriptionIcon } from "./WelcomeIcons";

export function DropOverlay({ target }: { target?: "scripts" | "editor" | null }) {
  // If dragging directly over the scripts pane, let ScriptsView show its targeted drop zone
  if (target === "scripts") {
    return null;
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        pointerEvents: "none",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
        background: "rgba(0,0,0,0.4)",
        backdropFilter: "blur(2px)",
        color: "white",
        transition: "var(--motion-interactive)",
      }}
    >
      <FolderOpenIcon sx={{ fontSize: 44 }} />
      <span style={{ fontSize: 20, fontWeight: 700, letterSpacing: "0.02em" }}>
        Drop to open as new project
      </span>
      <div style={{ display: "flex", gap: 8, opacity: 0.8, fontSize: 12, fontWeight: 500 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .pdf
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .fdx
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .fadein
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .scrite
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .docx
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .fountain
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .md
        </span>
        <span style={{ opacity: 0.35 }}>|</span>
        <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
          <DescriptionIcon sx={{ fontSize: 14 }} /> .actone
        </span>
      </div>
      <span style={{ fontSize: 11, opacity: 0.65, marginTop: 4 }}>
        (Drag over the Project pane on the left to add to current project)
      </span>
    </div>
  );
}
