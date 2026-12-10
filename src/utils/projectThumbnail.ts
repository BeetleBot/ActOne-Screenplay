export type ThumbnailQuality = "compressed" | "high";

const THUMBNAIL_PRESETS: Record<ThumbnailQuality, { maxSide: number; jpegQuality: number }> = {
  compressed: { maxSide: 400, jpegQuality: 0.82 },
  high: { maxSide: 1200, jpegQuality: 0.94 },
};

export interface ProjectDetails {
  projectGenre: string;
  projectLogline: string;
  projectThumbnail: string | null;
}

export function readProjectDetails(settings: Record<string, unknown>, previousThumbnail?: string): ProjectDetails {
  return {
    projectGenre: typeof settings.projectGenre === "string" ? settings.projectGenre : "",
    projectLogline: typeof settings.projectLogline === "string" ? settings.projectLogline : "",
    projectThumbnail: readProjectThumbnail("projectThumbnail" in settings ? settings : { projectThumbnail: previousThumbnail }) ?? null,
  };
}

export function readProjectThumbnail(settings: Record<string, unknown>): string | undefined {
  const image = settings.projectThumbnail;
  return typeof image === "string" && image.startsWith("data:image/jpeg;base64,") ? image : undefined;
}

export async function pickProjectThumbnail(quality: ThumbnailQuality = "compressed"): Promise<string | null> {
  const file = await new Promise<File | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
  if (!file) return null;

  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const { naturalWidth: w, naturalHeight: h } = image;
    if (!w || !h) throw new Error("The selected image is empty.");
    const { maxSide, jpegQuality } = THUMBNAIL_PRESETS[quality];
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Could not prepare the project image.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", jpegQuality);
  } finally {
    URL.revokeObjectURL(source);
  }
}
