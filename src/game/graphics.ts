// Graphics quality presets (pure data, no React/three). Chosen in the menu, saved with the settings.
export type Quality = "baja" | "media" | "alta";

export interface QualityPreset {
  /** Device pixel ratio range for the canvas. */
  dpr: [number, number];
  shadows: boolean;
  shadowMapSize: number;
  softShadows: boolean;
  ambientOcclusion: boolean;
  bloom: boolean;
  /** Fog end and camera far plane (m): how far the city is drawn. */
  viewDistance: number;
  /** Bump detail on asphalt and pavements. */
  surfaceDetail: boolean;
}

export const QUALITY_PRESETS: Record<Quality, QualityPreset> = {
  baja: { dpr: [0.75, 1], shadows: false, shadowMapSize: 512, softShadows: false, ambientOcclusion: false, bloom: false, viewDistance: 450, surfaceDetail: false },
  media: { dpr: [1, 1.25], shadows: true, shadowMapSize: 1024, softShadows: false, ambientOcclusion: false, bloom: true, viewDistance: 700, surfaceDetail: true },
  alta: { dpr: [1, 1.75], shadows: true, shadowMapSize: 2048, softShadows: true, ambientOcclusion: true, bloom: true, viewDistance: 900, surfaceDetail: true },
};

export const QUALITY_LABEL: Record<Quality, string> = { baja: "Baja", media: "Media", alta: "Alta" };

export function sanitizeQuality(v: unknown): Quality {
  return v === "baja" || v === "media" || v === "alta" ? v : "media";
}

/** Progressive city loading: layers appear in this order, one step every few frames. */
export const CITY_LOAD_STAGES = ["suelo y calles", "edificios", "árboles y señales", "detalles"] as const;
