export const interfaceSizes = [
  { label: "Compact", scale: 80 },
  { label: "Small", scale: 90 },
  { label: "Standard", scale: 100 },
  { label: "Large", scale: 125 },
  { label: "Extra Large", scale: 150 },
];

// Older releases stored arbitrary percentages. Choose the closest supported size.
export function normalizeScale(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 100;
  return interfaceSizes.reduce((best, size) =>
    Math.abs(size.scale - value) < Math.abs(best.scale - value) ? size : best
  ).scale;
}
