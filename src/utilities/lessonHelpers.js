import pb from "@/services/pb";

export const shuffleArray = (list) => {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

export const getSignVideoUrl = (sign) => {
  if (!sign?.video) return "";
  return pb.files.getURL(sign, sign.video);
};

export const getSignRepresentationUrl = (sign) => {
  if (!sign) return "";
  const file = sign.representation_image || sign.image;
  if (!file) return "";
  return pb.files.getURL(sign, file);
};

/**
 * Resuelve la secuencia de señas de una frase usando primero `phrases_orchestration`
 * y, si está vacía, buscando por glosas en el catálogo de señas.
 */
export const resolvePhraseSigns = (
  orchestratedSigns = [],
  phrase = null,
  signsCatalog = [],
  fallbackGlossTokens = [],
) => {
  if (Array.isArray(orchestratedSigns) && orchestratedSigns.length > 0) {
    return orchestratedSigns;
  }

  const rawTokens =
    Array.isArray(fallbackGlossTokens) && fallbackGlossTokens.length > 0
      ? fallbackGlossTokens
      : String(phrase?.glosses || "")
          .trim()
          .split(/\s+/)
          .filter(Boolean);

  if (rawTokens.length === 0 || !Array.isArray(signsCatalog)) return [];

  return rawTokens
    .map((gloss) =>
      signsCatalog.find(
        (s) =>
          s.gloss?.trim().toLowerCase() === String(gloss).trim().toLowerCase(),
      ),
    )
    .filter(Boolean);
};
