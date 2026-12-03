<script setup>
import { ref, onMounted, computed, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import Button from "@/components/Button.vue";
import Input from "@/components/Input.vue";
import Select from "@/components/Select.vue";
import pb from "@/services/pb";
import { useToast } from "@/stores/toast";
import {
  faPlus,
  faTrash,
  faArrowLeft,
  faPlay,
  faStop,
  faFilm,
  faCheck,
  faXmark,
  faShuffle,
  faBookOpen,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";

const route = useRoute();
const router = useRouter();
const { toast } = useToast();
const lessonId = route.params.id;

const DRAFT_KEY = `studio_challenge_draft_${lessonId}`;
const NEW_SIGN_KEY = "studio_newly_created_sign_id";
const NEW_PHRASE_KEY = "studio_newly_created_phrase_id";

// Estados principales
const lesson = ref(null);
const challenges = ref([]);
const signs = ref([]);
const phrases = ref([]);

// Buscadores
const signSearchQuery = ref("");
const phraseSearchQuery = ref("");
const optionPickerIndex = ref(null);
const optionSignSearch = ref("");
const pairPickerIndex = ref(null);
const pairSignSearch = ref("");
const reverseSlotTarget = ref(null); // 'correct' | 'wrong'

// Estado de selección del Reto activo en el Timeline
const activeChallengeIndex = ref(0);
const isEditingExisting = ref(false);
const hasDraftRestored = ref(false);

const createEmptyForm = () => ({
  id: null,
  target_type: "SIGN", // "SIGN" | "PHRASE" | "TRIVIA"
  challenge_type: "QUIZ_MULTIPLE",
  target_sign: "",
  target_phrase: "",
  sentence: "",
  position: challenges.value.length + 1,
  // Opción múltiple (2 a 4 señas: la primera es la correcta asociada a target_sign)
  quiz_sign_options: [
    { sign_id: "", is_correct: true },
    { sign_id: "", is_correct: false },
  ],
  // Emparejamiento (2 a 4 parejas de señas)
  matching_pairs: [{ sign_id: "" }, { sign_id: "" }],
  // Opción múltiple inversa (2 opciones: correcta e incorrecta, cada una puede ser SIGN o PHRASE)
  reverse_correct: { target_type: "SIGN", sign_id: "", phrase_id: "" },
  reverse_wrong: { target_type: "SIGN", sign_id: "", phrase_id: "" },
  // Completar / ordenar glosas en frase
  gloss_tokens: [],
  missing_gloss_index: 0,
  gloss_choices: [],
  // Trivia independiente
  trivia_options: ["", "", ""],
  config_correct_answer: "",
});

const challengeForm = ref(createEmptyForm());

// Previsualización general / bucle / simultánea
const isPreviewPlaying = ref(false);
const phraseSequenceSigns = ref([]);
const currentSequenceIndex = ref(0);
const previewVideoEl = ref(null);

// Previsualización individual para Emparejamiento (botón Play izquierdo)
const activeMatchingSignId = ref(null);
const matchingShuffleSeed = ref(0);

// Previsualización simultánea para Opción Múltiple Inversa
const reversePlaying = ref(false);
const reverseCorrectVideoEl = ref(null);
const reverseWrongVideoEl = ref(null);

const targetTypeOptions = [
  { label: "Seña", value: "SIGN" },
  { label: "Frase", value: "PHRASE" },
  { label: "Trivia (Independiente)", value: "TRIVIA" },
];

const signChallengeTypeOptions = [
  { label: "Opción Múltiple", value: "QUIZ_MULTIPLE" },
  { label: "Emparejamiento", value: "MATCHING" },
  { label: "Opción Múltiple Inversa", value: "REVERSE_QUIZ" },
  { label: "Aclaración o Curiosidad", value: "CURIOSITY" },
];

const phraseChallengeTypeOptions = [
  { label: "Completar la Frase con Glosa Faltante", value: "FILL_GLOSS" },
  { label: "Ordenar las Glosas", value: "ORDER_GLOSS" },
  { label: "Opción Múltiple Inversa", value: "REVERSE_QUIZ" },
  { label: "Aclaración o Curiosidad", value: "CURIOSITY" },
];

const availableChallengeTypeOptions = computed(() => {
  if (challengeForm.value.target_type === "PHRASE") {
    return phraseChallengeTypeOptions;
  }
  if (challengeForm.value.target_type === "TRIVIA") {
    return [{ label: "Trivia", value: "TRIVIA" }];
  }
  return signChallengeTypeOptions;
});

const getSignById = (id) => signs.value.find((s) => s.id === id) || null;
const getPhraseById = (id) => phrases.value.find((p) => p.id === id) || null;

const getSignVideoUrl = (sign) => {
  if (!sign || !sign.video) return "";
  return pb.files.getURL(sign, sign.video);
};

const getSignRepresentationUrl = (sign) => {
  if (!sign) return "";
  const field = sign.representation_image || sign.image;
  if (!field) return "";
  return pb.files.getURL(sign, field);
};

const filteredSigns = computed(() => {
  const q = signSearchQuery.value.trim().toLowerCase();
  if (!q) return signs.value;
  return signs.value.filter(
    (s) =>
      s.gloss?.toLowerCase().includes(q) ||
      s.meaning?.toLowerCase().includes(q),
  );
});

const filteredPhrases = computed(() => {
  const q = phraseSearchQuery.value.trim().toLowerCase();
  if (!q) return phrases.value;
  return phrases.value.filter(
    (p) =>
      p.sentence_meaning?.toLowerCase().includes(q) ||
      p.glosses?.toLowerCase().includes(q) ||
      p.emotion?.toLowerCase().includes(q),
  );
});

const filteredOptionSigns = computed(() => {
  const q = optionSignSearch.value.trim().toLowerCase();
  if (!q) return signs.value;
  return signs.value.filter(
    (s) =>
      s.gloss?.toLowerCase().includes(q) ||
      s.meaning?.toLowerCase().includes(q),
  );
});

const filteredPairSigns = computed(() => {
  const q = pairSignSearch.value.trim().toLowerCase();
  if (!q) return signs.value;
  return signs.value.filter(
    (s) =>
      s.gloss?.toLowerCase().includes(q) ||
      s.meaning?.toLowerCase().includes(q),
  );
});

const selectedSignObj = computed(() =>
  getSignById(challengeForm.value.target_sign),
);

const selectedPhraseObj = computed(() =>
  getPhraseById(challengeForm.value.target_phrase),
);

const stopAllPreviews = () => {
  isPreviewPlaying.value = false;
  activeMatchingSignId.value = null;
  reversePlaying.value = false;
  currentSequenceIndex.value = 0;
  previewVideoEl.value?.pause?.();
  reverseCorrectVideoEl.value?.pause?.();
  reverseWrongVideoEl.value?.pause?.();
};

const loadPhraseOrchestration = async (phraseId) => {
  phraseSequenceSigns.value = [];
  currentSequenceIndex.value = 0;
  if (!phraseId) return [];

  try {
    const rows = await pb.collection("phrases_orchestration").getFullList({
      filter: `phrase = "${phraseId}"`,
      sort: "position",
      expand: "sign",
    });
    const seq = rows.map((r) => r.expand?.sign).filter(Boolean);
    phraseSequenceSigns.value = seq;
    return seq;
  } catch (err) {
    console.warn("No se pudo cargar la orquestación de la frase:", err);
    return [];
  }
};

// Sincronizar tipo de reto al cambiar el objetivo (Seña / Frase / Trivia)
watch(
  () => challengeForm.value.target_type,
  (newTarget) => {
    stopAllPreviews();
    if (newTarget === "TRIVIA") {
      challengeForm.value.challenge_type = "TRIVIA";
      return;
    }
    const validValues =
      newTarget === "PHRASE"
        ? phraseChallengeTypeOptions.map((o) => o.value)
        : signChallengeTypeOptions.map((o) => o.value);

    if (!validValues.includes(challengeForm.value.challenge_type)) {
      challengeForm.value.challenge_type = validValues[0];
    }
  },
);

watch(
  () => challengeForm.value.challenge_type,
  () => {
    stopAllPreviews();
  },
);

// Al asociar una seña principal en Opción Múltiple, rellena automáticamente la opción correcta (índice 0)
watch(
  () => challengeForm.value.target_sign,
  (newSignId) => {
    stopAllPreviews();
    if (
      challengeForm.value.target_type === "SIGN" &&
      challengeForm.value.challenge_type === "QUIZ_MULTIPLE"
    ) {
      if (challengeForm.value.quiz_sign_options.length > 0) {
        challengeForm.value.quiz_sign_options[0].sign_id = newSignId || "";
        challengeForm.value.quiz_sign_options[0].is_correct = true;
      }
      const sign = getSignById(newSignId);
      if (sign) {
        challengeForm.value.config_correct_answer =
          sign.meaning || sign.gloss || "";
      }
    }
  },
);

// Al asociar una frase, carga glosas modulares para Completar / Ordenar
watch(
  () => challengeForm.value.target_phrase,
  async (newPhraseId) => {
    stopAllPreviews();
    if (!newPhraseId) {
      phraseSequenceSigns.value = [];
      return;
    }
    const seq = await loadPhraseOrchestration(newPhraseId);
    const phraseObj = getPhraseById(newPhraseId);

    const tokensFromSeq = seq.map((s) => (s.gloss || "").trim()).filter(Boolean);
    const tokensFromPhrase = (phraseObj?.glosses || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const tokens = tokensFromSeq.length > 0 ? tokensFromSeq : tokensFromPhrase;
    if (tokens.length > 0 && challengeForm.value.gloss_tokens.length === 0) {
      challengeForm.value.gloss_tokens = tokens;
      challengeForm.value.missing_gloss_index = Math.min(
        challengeForm.value.missing_gloss_index || 0,
        tokens.length - 1,
      );
      challengeForm.value.gloss_choices = [...new Set(tokens)];
    }
  },
);

// Helpers Opción Múltiple (2 a 4 opciones)
const addQuizOption = () => {
  if (challengeForm.value.quiz_sign_options.length < 4) {
    challengeForm.value.quiz_sign_options.push({
      sign_id: "",
      is_correct: false,
    });
  }
};

const removeQuizOption = (idx) => {
  if (idx === 0) return; // La opción 0 corresponde a la seña principal correcta
  if (challengeForm.value.quiz_sign_options.length > 2) {
    challengeForm.value.quiz_sign_options.splice(idx, 1);
    if (optionPickerIndex.value === idx) optionPickerIndex.value = null;
  }
};

const assignSignToQuizOption = (optIdx, signId) => {
  if (optIdx === 0) {
    challengeForm.value.target_sign = signId;
  }
  challengeForm.value.quiz_sign_options[optIdx].sign_id = signId;
  if (optIdx === 0) {
    const s = getSignById(signId);
    challengeForm.value.config_correct_answer = s?.meaning || s?.gloss || "";
  }
  optionPickerIndex.value = null;
};

// Helpers Emparejamiento (2 a 4 parejas, Play a la izquierda, Significado a la derecha)
const addMatchingPair = () => {
  if (challengeForm.value.matching_pairs.length < 4) {
    challengeForm.value.matching_pairs.push({ sign_id: "" });
  }
};

const removeMatchingPair = (idx) => {
  if (challengeForm.value.matching_pairs.length > 2) {
    challengeForm.value.matching_pairs.splice(idx, 1);
    if (pairPickerIndex.value === idx) pairPickerIndex.value = null;
  }
};

const assignSignToMatchingPair = (pairIdx, signId) => {
  challengeForm.value.matching_pairs[pairIdx].sign_id = signId;
  pairPickerIndex.value = null;
};

const validMatchingPairs = computed(() =>
  challengeForm.value.matching_pairs
    .map((p, idx) => ({ pairIndex: idx, sign: getSignById(p.sign_id) }))
    .filter((item) => Boolean(item.sign)),
);

const shuffledMatchingMeanings = computed(() => {
  // Referencia reactiva a matchingShuffleSeed para reordenar
  void matchingShuffleSeed.value;
  const list = validMatchingPairs.value.map((item) => ({
    pairIndex: item.pairIndex,
    signId: item.sign.id,
    meaning: item.sign.meaning || item.sign.gloss,
  }));
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
});

const playMatchingSignVideo = (signId) => {
  if (!signId) return;
  activeMatchingSignId.value =
    activeMatchingSignId.value === signId ? null : signId;
};

// Helpers Glosas (Completar / Ordenar)
const addGlossToken = () => {
  challengeForm.value.gloss_tokens.push("");
};

const removeGlossToken = (idx) => {
  challengeForm.value.gloss_tokens.splice(idx, 1);
  if (
    challengeForm.value.missing_gloss_index >=
    challengeForm.value.gloss_tokens.length
  ) {
    challengeForm.value.missing_gloss_index = Math.max(
      0,
      challengeForm.value.gloss_tokens.length - 1,
    );
  }
};

const addGlossChoice = () => {
  challengeForm.value.gloss_choices.push("");
};

const removeGlossChoice = (idx) => {
  challengeForm.value.gloss_choices.splice(idx, 1);
};

// Previsualización en bucle para Aclaración o Curiosidad
const curiosityVideoUrl = computed(() => {
  if (challengeForm.value.target_type === "SIGN") {
    return getSignVideoUrl(selectedSignObj.value);
  }
  const seqSign = phraseSequenceSigns.value[currentSequenceIndex.value];
  return getSignVideoUrl(seqSign);
});

const toggleCuriosityLoop = async () => {
  if (isPreviewPlaying.value) {
    stopAllPreviews();
    return;
  }
  if (
    challengeForm.value.target_type === "PHRASE" &&
    challengeForm.value.target_phrase &&
    phraseSequenceSigns.value.length === 0
  ) {
    await loadPhraseOrchestration(challengeForm.value.target_phrase);
  }
  currentSequenceIndex.value = 0;
  isPreviewPlaying.value = true;
};

const onCuriosityVideoEnded = () => {
  if (
    challengeForm.value.target_type === "PHRASE" &&
    phraseSequenceSigns.value.length > 0
  ) {
    currentSequenceIndex.value =
      (currentSequenceIndex.value + 1) % phraseSequenceSigns.value.length;
    return;
  }
  if (previewVideoEl.value) {
    previewVideoEl.value.currentTime = 0;
    previewVideoEl.value.play?.().catch(() => {});
  }
};

// Previsualización simultánea para Opción Múltiple Inversa (2 videos a la vez)
const reverseCorrectVideoUrl = computed(() => {
  const slot = challengeForm.value.reverse_correct;
  if (slot.target_type === "PHRASE") {
    const p = getPhraseById(slot.phrase_id);
    const firstGloss = (p?.glosses || "").trim().split(/\s+/)[0];
    const matchSign = signs.value.find(
      (s) => s.gloss?.toLowerCase() === firstGloss?.toLowerCase(),
    );
    return getSignVideoUrl(matchSign);
  }
  return getSignVideoUrl(getSignById(slot.sign_id));
});

const reverseWrongVideoUrl = computed(() => {
  const slot = challengeForm.value.reverse_wrong;
  if (slot.target_type === "PHRASE") {
    const p = getPhraseById(slot.phrase_id);
    const firstGloss = (p?.glosses || "").trim().split(/\s+/)[0];
    const matchSign = signs.value.find(
      (s) => s.gloss?.toLowerCase() === firstGloss?.toLowerCase(),
    );
    return getSignVideoUrl(matchSign);
  }
  return getSignVideoUrl(getSignById(slot.sign_id));
});

const toggleReverseSimultaneousPreview = async () => {
  if (reversePlaying.value) {
    reversePlaying.value = false;
    reverseCorrectVideoEl.value?.pause?.();
    reverseWrongVideoEl.value?.pause?.();
    return;
  }
  reversePlaying.value = true;
  await new Promise((r) => setTimeout(r, 40));
  reverseCorrectVideoEl.value?.play?.().catch(() => {});
  reverseWrongVideoEl.value?.play?.().catch(() => {});
};

const getShortLabel = (type) => {
  switch (type) {
    case "QUIZ_MULTIPLE":
      return "Opción Múltiple";
    case "MATCHING":
      return "Emparejar";
    case "REVERSE_QUIZ":
      return "Inversa";
    case "CURIOSITY":
      return "Curiosidad";
    case "FILL_GLOSS":
      return "Completar Glosa";
    case "ORDER_GLOSS":
      return "Ordenar Glosas";
    case "TRIVIA":
      return "Trivia";
    default:
      return "Reto";
  }
};

const loadChallengeIntoForm = (index) => {
  stopAllPreviews();
  if (challenges.value.length === 0 || index >= challenges.value.length) {
    resetFormForNewChallenge();
    return;
  }

  activeChallengeIndex.value = index;
  isEditingExisting.value = true;
  hasDraftRestored.value = false;
  sessionStorage.removeItem(DRAFT_KEY);

  const item = challenges.value[index];
  let cfg = {};
  try {
    if (item.challenge_config) {
      cfg =
        typeof item.challenge_config === "string"
          ? JSON.parse(item.challenge_config)
          : item.challenge_config;
    }
  } catch (e) {
    console.warn("Error parseando challenge_config:", e);
  }

  const normalizedTarget = (item.target_type || "SIGN").toUpperCase();

  challengeForm.value = {
    ...createEmptyForm(),
    id: item.id,
    target_type:
      item.challenge_type === "TRIVIA"
        ? "TRIVIA"
        : normalizedTarget === "PHRASE"
          ? "PHRASE"
          : "SIGN",
    challenge_type: item.challenge_type || "QUIZ_MULTIPLE",
    target_sign: item.target_sign || "",
    target_phrase: item.target_phrase || "",
    sentence: item.sentence || "",
    position: item.position || index + 1,
    quiz_sign_options:
      Array.isArray(cfg.quiz_sign_options) && cfg.quiz_sign_options.length >= 2
        ? cfg.quiz_sign_options.slice(0, 4)
        : [
            { sign_id: item.target_sign || "", is_correct: true },
            { sign_id: "", is_correct: false },
          ],
    matching_pairs:
      Array.isArray(cfg.matching_pairs) && cfg.matching_pairs.length >= 2
        ? cfg.matching_pairs.slice(0, 4)
        : [{ sign_id: "" }, { sign_id: "" }],
    reverse_correct: cfg.reverse_correct || {
      target_type: normalizedTarget === "PHRASE" ? "PHRASE" : "SIGN",
      sign_id: item.target_sign || "",
      phrase_id: item.target_phrase || "",
    },
    reverse_wrong: cfg.reverse_wrong || {
      target_type: normalizedTarget === "PHRASE" ? "PHRASE" : "SIGN",
      sign_id: "",
      phrase_id: "",
    },
    gloss_tokens: Array.isArray(cfg.gloss_tokens) ? cfg.gloss_tokens : [],
    missing_gloss_index: Number(cfg.missing_gloss_index || 0),
    gloss_choices: Array.isArray(cfg.gloss_choices) ? cfg.gloss_choices : [],
    trivia_options:
      Array.isArray(cfg.options) && cfg.options.length > 0
        ? cfg.options
        : ["", "", ""],
    config_correct_answer: cfg.correct_answer || "",
  };
};

const resetFormForNewChallenge = () => {
  stopAllPreviews();
  activeChallengeIndex.value = challenges.value.length;
  isEditingExisting.value = false;
  hasDraftRestored.value = false;
  sessionStorage.removeItem(DRAFT_KEY);
  challengeForm.value = createEmptyForm();
};

const saveDraftAndNavigate = (path, slot = null) => {
  if (slot) {
    reverseSlotTarget.value = slot;
  }
  sessionStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({
      activeChallengeIndex: activeChallengeIndex.value,
      isEditingExisting: isEditingExisting.value,
      reverseSlotTarget: reverseSlotTarget.value,
      form: JSON.parse(JSON.stringify(challengeForm.value)),
    }),
  );

  router.push({
    path,
    query: { returnTo: route.fullPath },
  });
};

const goToCreateSign = (slot = null) =>
  saveDraftAndNavigate("/studio/signs/new", slot);
const goToCreatePhrase = (slot = null) =>
  saveDraftAndNavigate("/studio/phrases/new", slot);

const fetchLessonData = async () => {
  try {
    lesson.value = await pb.collection("lessons").getOne(lessonId);

    const challengeRecords = await pb.collection("challenges").getFullList({
      filter: `lesson_id = "${lessonId}"`,
      sort: "position",
    });
    challenges.value = challengeRecords;

    const signRecords = await pb.collection("signs").getFullList({
      sort: "gloss",
    });
    signs.value = [...signRecords];

    phrases.value = await pb
      .collection("phrases")
      .getFullList({ sort: "-created" })
      .catch(() => []);

    const rawDraft = sessionStorage.getItem(DRAFT_KEY);
    const newlyCreatedSignId = sessionStorage.getItem(NEW_SIGN_KEY);
    const newlyCreatedPhraseId = sessionStorage.getItem(NEW_PHRASE_KEY);

    if (rawDraft) {
      const draft = JSON.parse(rawDraft);
      if (typeof draft.activeChallengeIndex === "number") {
        activeChallengeIndex.value = draft.activeChallengeIndex;
      }
      isEditingExisting.value = Boolean(draft.isEditingExisting);
      reverseSlotTarget.value = draft.reverseSlotTarget || null;
      challengeForm.value = {
        ...createEmptyForm(),
        ...(draft.form || {}),
      };
      hasDraftRestored.value = true;
      sessionStorage.removeItem(DRAFT_KEY);
    } else if (challenges.value.length > 0) {
      loadChallengeIntoForm(0);
    } else {
      resetFormForNewChallenge();
    }

    if (newlyCreatedSignId) {
      if (reverseSlotTarget.value === "correct") {
        challengeForm.value.reverse_correct.target_type = "SIGN";
        challengeForm.value.reverse_correct.sign_id = newlyCreatedSignId;
        challengeForm.value.reverse_correct.phrase_id = "";
      } else if (reverseSlotTarget.value === "wrong") {
        challengeForm.value.reverse_wrong.target_type = "SIGN";
        challengeForm.value.reverse_wrong.sign_id = newlyCreatedSignId;
        challengeForm.value.reverse_wrong.phrase_id = "";
      } else {
        challengeForm.value.target_type = "SIGN";
        challengeForm.value.target_sign = newlyCreatedSignId;
        challengeForm.value.target_phrase = "";
      }
      reverseSlotTarget.value = null;
      sessionStorage.removeItem(NEW_SIGN_KEY);
    }

    if (newlyCreatedPhraseId) {
      if (reverseSlotTarget.value === "correct") {
        challengeForm.value.reverse_correct.target_type = "PHRASE";
        challengeForm.value.reverse_correct.phrase_id = newlyCreatedPhraseId;
        challengeForm.value.reverse_correct.sign_id = "";
      } else if (reverseSlotTarget.value === "wrong") {
        challengeForm.value.reverse_wrong.target_type = "PHRASE";
        challengeForm.value.reverse_wrong.phrase_id = newlyCreatedPhraseId;
        challengeForm.value.reverse_wrong.sign_id = "";
      } else {
        challengeForm.value.target_type = "PHRASE";
        challengeForm.value.target_phrase = newlyCreatedPhraseId;
        challengeForm.value.target_sign = "";
      }
      reverseSlotTarget.value = null;
      sessionStorage.removeItem(NEW_PHRASE_KEY);
    }

    if (challengeForm.value.target_phrase) {
      await loadPhraseOrchestration(challengeForm.value.target_phrase);
    }
  } catch (error) {
    console.error("Error al cargar los datos de la lección:", error);
  }
};

onMounted(() => {
  fetchLessonData();
});

const goBack = () => {
  sessionStorage.removeItem(DRAFT_KEY);
  router.push("/studio/route");
};

const saveChallenge = async () => {
  try {
    const form = challengeForm.value;
    const isTrivia = form.target_type === "TRIVIA";
    const isSign = form.target_type === "SIGN";
    const isPhrase = form.target_type === "PHRASE";

    let correctAnswer = form.config_correct_answer || "";
    if (
      isSign &&
      form.challenge_type === "QUIZ_MULTIPLE" &&
      form.target_sign
    ) {
      const mainSign = getSignById(form.target_sign);
      correctAnswer = mainSign?.meaning || mainSign?.gloss || correctAnswer;
    } else if (
      isPhrase &&
      form.challenge_type === "FILL_GLOSS" &&
      form.gloss_tokens.length > 0
    ) {
      correctAnswer =
        form.gloss_tokens[form.missing_gloss_index] || correctAnswer;
    } else if (isPhrase && form.challenge_type === "ORDER_GLOSS") {
      correctAnswer = form.gloss_tokens.filter(Boolean).join(" ");
    }

    const configData = {
      correct_answer: correctAnswer,
      quiz_sign_options: form.quiz_sign_options,
      matching_pairs: form.matching_pairs,
      reverse_correct: form.reverse_correct,
      reverse_wrong: form.reverse_wrong,
      gloss_tokens: form.gloss_tokens.map((g) => String(g).trim()),
      missing_gloss_index: Number(form.missing_gloss_index || 0),
      gloss_choices: form.gloss_choices.map((g) => String(g).trim()),
      options: form.trivia_options.map((o) => String(o).trim()),
    };

    const payload = {
      lesson_id: lessonId,
      challenge_type: isTrivia ? "TRIVIA" : form.challenge_type,
      target_type: isTrivia ? "TRIVIA" : form.target_type,
      target_sign: isSign ? form.target_sign || null : null,
      target_phrase: isPhrase ? form.target_phrase || null : null,
      sentence: form.sentence,
      position: Number(form.position),
      challenge_config: JSON.stringify(configData),
    };

    const isEditing = Boolean(form.id);
    if (isEditing) {
      await pb.collection("challenges").update(form.id, payload);
    } else {
      await pb.collection("challenges").create(payload);
    }

    sessionStorage.removeItem(DRAFT_KEY);
    hasDraftRestored.value = false;

    const savedIndex = activeChallengeIndex.value;
    await fetchLessonData();
    if (savedIndex < challenges.value.length) {
      loadChallengeIntoForm(savedIndex);
    }
    toast.success(
      isEditing
        ? "Reto actualizado correctamente."
        : "Reto añadido a la lección.",
      isEditing ? "Reto actualizado" : "Reto creado",
    );
  } catch (error) {
    console.error("Error al guardar el reto:", error);
    toast.error("Hubo un error al registrar el reto.");
  }
};

const deleteChallenge = async () => {
  if (!challengeForm.value.id) return;
  if (!confirm("¿Estás seguro de eliminar este reto?")) return;

  try {
    await pb.collection("challenges").delete(challengeForm.value.id);
    await fetchLessonData();
    toast.success("Reto eliminado de la lección.", "Reto eliminado");
  } catch (error) {
    console.error("Error al eliminar el reto:", error);
    toast.error("No se pudo eliminar el reto.");
  }
};
</script>

<template>
  <!-- Header Principal -->
  <header
    class="w-full max-w-2xl mx-auto flex justify-between px-4 py-4 max-lg:py-0 border-gray-300 h-15 flex items-center max-lg:shrink-0 max-lg:w-full max-lg:bg-white"
  >
    <div class="flex items-center gap-3">
      <button
        @click="goBack"
        class="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 transition-colors cursor-pointer"
      >
        <FontAwesomeIcon :icon="faArrowLeft" class="text-base" />
      </button>
      <div>
        <span
          class="text-[10px] font-black text-teal-600 uppercase tracking-wider"
          >Editor de Lección</span
        >
        <h1
          class="font-black text-sm text-teal-950 truncate max-w-[200px] sm:max-w-md"
        >
          {{ lesson ? lesson.title : "Cargando..." }}
        </h1>
      </div>
    </div>
  </header>

  <main class="w-full overflow-y-auto max-w-2xl mx-auto h-full pb-24">
    <!-- Sub-Header: Línea de Tiempo Horizontal -->
    <div
      class="w-full max-w-2xl px-2 mx-auto bg-slate-100/90 border-b border-slate-200 py-2 mb-4"
    >
      <div class="text-center">
        <span class="text-xs font-black text-slate-700 tracking-tight"
          >Línea de Tiempo</span
        >
      </div>

      <div class="flex items-center gap-2">
        <div
          class="overflow-x-auto no-scrollbar w-full h-15 px-4 flex items-center gap-2"
        >
          <button
            v-for="(item, idx) in challenges"
            :key="item.id || idx"
            @click="loadChallengeIntoForm(idx)"
            :class="[
              'px-3.5 py-1.5 rounded-2xl text-xs font-black border-2 transition-all shrink-0 cursor-pointer flex items-center gap-1.5',
              activeChallengeIndex === idx && isEditingExisting
                ? 'bg-teal-500 text-white border-teal-600 shadow-sm scale-105'
                : 'bg-white text-slate-700 border-slate-300 hover:border-teal-400',
            ]"
          >
            <span>{{ idx + 1 }}. {{ getShortLabel(item.challenge_type) }}</span>
          </button>
        </div>

        <div
          class="w-min p-2 border-l-2 border-slate-300 flex items-center justify-center"
        >
          <button
            @click="resetFormForNewChallenge"
            :class="[
              'w-9 h-9 rounded-2xl border-2 flex items-center justify-center shrink-0 cursor-pointer transition-all',
              !isEditingExisting
                ? 'bg-teal-500 text-white border-teal-600 scale-105'
                : 'bg-white text-teal-600 border-teal-500 hover:bg-teal-50',
            ]"
            title="Agregar nuevo reto"
          >
            <FontAwesomeIcon :icon="faPlus" class="text-sm" />
          </button>
        </div>
      </div>
    </div>

    <div class="bg-white p-4 rounded-3xl space-y-4">
      <div
        class="flex items-center justify-between pb-3 border-b border-slate-100"
      >
        <div class="flex items-center gap-2">
          <h2 class="font-black text-teal-950 text-base">
            {{
              isEditingExisting
                ? `Configurar Reto #${activeChallengeIndex + 1}`
                : "Crear Nuevo Reto"
            }}
          </h2>
          <span
            v-if="hasDraftRestored"
            class="text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full"
          >
            Borrador
          </span>
        </div>

        <button
          v-if="isEditingExisting"
          @click="deleteChallenge"
          class="text-xs font-black text-red-600 bg-red-50 hover:bg-red-100 px-3 py-1.5 rounded-xl border border-red-200 flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <FontAwesomeIcon :icon="faTrash" />
          <span>Eliminar</span>
        </button>
      </div>

      <form @submit.prevent="saveChallenge" class="space-y-4">
        <!-- 1. Primero Objetivo: Seña / Frase / Trivia -->
        <Select
          v-model="challengeForm.target_type"
          :options="targetTypeOptions"
          variant="studio"
          required
        >
          Objetivo del Reto
        </Select>

        <!-- 2. Tipo de Reto según Seña o Frase (Trivia es independiente) -->
        <Select
          v-if="challengeForm.target_type !== 'TRIVIA'"
          v-model="challengeForm.challenge_type"
          :options="availableChallengeTypeOptions"
          variant="studio"
          required
        >
          Tipo de Reto
        </Select>

        <!-- ========================================================= -->
        <!-- FLUJO TRIVIA (Independiente: pregunta + respuestas)        -->
        <!-- ========================================================= -->
        <template v-if="challengeForm.target_type === 'TRIVIA'">
          <Input
            v-model="challengeForm.sentence"
            variant="studio"
            placeholder="Ej. ¿Qué es una glosa en LSV?"
            required
          >
            Pregunta de Trivia
          </Input>

          <div
            class="p-4 rounded-2xl bg-teal-50/50 border-2 border-teal-100 space-y-3"
          >
            <div class="flex items-center justify-between">
              <h3
                class="font-black text-teal-900 text-xs uppercase tracking-wider"
              >
                Opciones de Respuesta
              </h3>
              <button
                type="button"
                @click="challengeForm.trivia_options.push('')"
                class="text-xs font-black text-teal-700 hover:underline cursor-pointer"
              >
                + Opción
              </button>
            </div>

            <div class="space-y-2">
              <div
                v-for="(opt, idx) in challengeForm.trivia_options"
                :key="idx"
                class="flex items-center gap-2"
              >
                <input
                  v-model="challengeForm.trivia_options[idx]"
                  type="text"
                  :placeholder="`Opción ${idx + 1}`"
                  required
                  class="px-3 py-2 rounded-xl w-full text-sm font-bold border-2 border-slate-200 bg-white focus:border-teal-600 focus:outline-none"
                />
                <button
                  v-if="challengeForm.trivia_options.length > 2"
                  type="button"
                  @click="challengeForm.trivia_options.splice(idx, 1)"
                  class="p-2 text-red-500 hover:bg-red-50 rounded-xl cursor-pointer"
                >
                  <FontAwesomeIcon :icon="faTrash" class="text-xs" />
                </button>
              </div>
            </div>

            <Input
              v-model="challengeForm.config_correct_answer"
              variant="studio"
              placeholder="Escribe la respuesta correcta exacta"
              required
            >
              Respuesta Correcta
            </Input>
          </div>
        </template>

        <!-- ========================================================= -->
        <!-- FLUJO OPCIÓN MÚLTIPLE INVERSA (Seña o Frase, 2 videos)   -->
        <!-- ========================================================= -->
        <template
          v-else-if="challengeForm.challenge_type === 'REVERSE_QUIZ'"
        >
          <Input
            v-model="challengeForm.sentence"
            variant="studio"
            placeholder='Ej. ¿Qué seña es: "¿Hola tu nombre cual es?"?'
            required
          >
            Pregunta / Enunciado
          </Input>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <!-- Opción Correcta -->
            <div
              class="p-3.5 rounded-2xl border-2 border-emerald-300 bg-emerald-50/40 space-y-2.5"
            >
              <div class="flex items-center justify-between">
                <span class="text-xs font-black text-emerald-900"
                  >Video 1 • Respuesta Correcta</span
                >
                <select
                  v-model="challengeForm.reverse_correct.target_type"
                  class="text-[11px] font-black rounded-lg border border-emerald-300 bg-white px-2 py-1"
                >
                  <option value="SIGN">Seña</option>
                  <option value="PHRASE">Frase</option>
                </select>
              </div>

              <template
                v-if="challengeForm.reverse_correct.target_type === 'SIGN'"
              >
                <div class="flex justify-end">
                  <button
                    type="button"
                    @click="goToCreateSign('correct')"
                    class="text-[11px] font-black text-teal-700 hover:underline cursor-pointer"
                  >
                    + Nueva seña
                  </button>
                </div>
                <select
                  v-model="challengeForm.reverse_correct.sign_id"
                  class="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold"
                >
                  <option value="">Selecciona seña correcta...</option>
                  <option v-for="s in signs" :key="s.id" :value="s.id">
                    {{ s.gloss }} — {{ s.meaning }}
                  </option>
                </select>
              </template>

              <template v-else>
                <div class="flex justify-end">
                  <button
                    type="button"
                    @click="goToCreatePhrase('correct')"
                    class="text-[11px] font-black text-teal-700 hover:underline cursor-pointer"
                  >
                    + Nueva frase
                  </button>
                </div>
                <select
                  v-model="challengeForm.reverse_correct.phrase_id"
                  class="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold"
                >
                  <option value="">Selecciona frase correcta...</option>
                  <option v-for="p in phrases" :key="p.id" :value="p.id">
                    {{ p.sentence_meaning || p.glosses || p.id }}
                  </option>
                </select>
              </template>
            </div>

            <!-- Opción Incorrecta -->
            <div
              class="p-3.5 rounded-2xl border-2 border-rose-200 bg-rose-50/40 space-y-2.5"
            >
              <div class="flex items-center justify-between">
                <span class="text-xs font-black text-rose-900"
                  >Video 2 • Respuesta Incorrecta</span
                >
                <select
                  v-model="challengeForm.reverse_wrong.target_type"
                  class="text-[11px] font-black rounded-lg border border-rose-300 bg-white px-2 py-1"
                >
                  <option value="SIGN">Seña</option>
                  <option value="PHRASE">Frase</option>
                </select>
              </div>

              <template
                v-if="challengeForm.reverse_wrong.target_type === 'SIGN'"
              >
                <div class="flex justify-end">
                  <button
                    type="button"
                    @click="goToCreateSign('wrong')"
                    class="text-[11px] font-black text-teal-700 hover:underline cursor-pointer"
                  >
                    + Nueva seña
                  </button>
                </div>
                <select
                  v-model="challengeForm.reverse_wrong.sign_id"
                  class="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold"
                >
                  <option value="">Selecciona seña distractora...</option>
                  <option v-for="s in signs" :key="s.id" :value="s.id">
                    {{ s.gloss }} — {{ s.meaning }}
                  </option>
                </select>
              </template>

              <template v-else>
                <div class="flex justify-end">
                  <button
                    type="button"
                    @click="goToCreatePhrase('wrong')"
                    class="text-[11px] font-black text-teal-700 hover:underline cursor-pointer"
                  >
                    + Nueva frase distractora
                  </button>
                </div>
                <select
                  v-model="challengeForm.reverse_wrong.phrase_id"
                  class="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold"
                >
                  <option value="">Selecciona frase distractora...</option>
                  <option v-for="p in phrases" :key="p.id" :value="p.id">
                    {{ p.sentence_meaning || p.glosses || p.id }}
                  </option>
                </select>
              </template>
            </div>
          </div>

          <!-- Reproducción simultánea de los 2 videos -->
          <section
            class="p-3.5 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-3"
          >
            <div class="flex items-center justify-between">
              <span class="text-xs font-black text-teal-950 flex items-center gap-1.5">
                <FontAwesomeIcon :icon="faFilm" class="text-teal-600" />
                <span>Vista Previa Simultánea (2 Videos)</span>
              </span>
              <button
                type="button"
                @click="toggleReverseSimultaneousPreview"
                class="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <FontAwesomeIcon :icon="reversePlaying ? faStop : faPlay" />
                <span>{{
                  reversePlaying ? "Detener ambos" : "Reproducir ambos"
                }}</span>
              </button>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div
                class="rounded-xl overflow-hidden bg-slate-950 aspect-[13/10] border-2 border-emerald-400 relative"
              >
                <video
                  v-if="reverseCorrectVideoUrl"
                  ref="reverseCorrectVideoEl"
                  :src="reverseCorrectVideoUrl"
                  playsinline
                  class="w-full h-full object-cover"
                />
                <div
                  v-else
                  class="w-full h-full flex items-center justify-center text-[11px] font-bold text-slate-400 p-2 text-center"
                >
                  Sin video (Correcta)
                </div>
                <span
                  class="absolute bottom-1.5 left-1.5 text-[10px] font-black bg-emerald-600/90 text-white px-2 py-0.5 rounded-lg"
                >
                  Correcta
                </span>
              </div>

              <div
                class="rounded-xl overflow-hidden bg-slate-950 aspect-[13/10] border-2 border-rose-400 relative"
              >
                <video
                  v-if="reverseWrongVideoUrl"
                  ref="reverseWrongVideoEl"
                  :src="reverseWrongVideoUrl"
                  playsinline
                  class="w-full h-full object-cover"
                />
                <div
                  v-else
                  class="w-full h-full flex items-center justify-center text-[11px] font-bold text-slate-400 p-2 text-center"
                >
                  Sin video (Incorrecta)
                </div>
                <span
                  class="absolute bottom-1.5 left-1.5 text-[10px] font-black bg-rose-600/90 text-white px-2 py-0.5 rounded-lg"
                >
                  Incorrecta
                </span>
              </div>
            </div>
          </section>
        </template>

        <!-- ========================================================= -->
        <!-- FLUJO ACLARACIÓN O CURIOSIDAD (Seña o Frase en bucle)     -->
        <!-- ========================================================= -->
        <template v-else-if="challengeForm.challenge_type === 'CURIOSITY'">
          <div
            v-if="challengeForm.target_type === 'SIGN'"
            class="p-3.5 rounded-2xl border-2 border-slate-200 bg-slate-50/60 space-y-2.5"
          >
            <div class="flex justify-between items-center">
              <label class="font-black text-teal-900 text-sm"
                >Seña en Bucle</label
              >
              <button
                type="button"
                @click="goToCreateSign()"
                class="text-xs font-black text-teal-700 hover:underline cursor-pointer"
              >
                + Crear nueva seña
              </button>
            </div>
            <select
              v-model="challengeForm.target_sign"
              class="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold"
            >
              <option value="">Selecciona una seña...</option>
              <option v-for="s in signs" :key="s.id" :value="s.id">
                {{ s.gloss }} — {{ s.meaning }}
              </option>
            </select>
          </div>

          <div
            v-else
            class="p-3.5 rounded-2xl border-2 border-slate-200 bg-slate-50/60 space-y-2.5"
          >
            <div class="flex justify-between items-center">
              <label class="font-black text-teal-900 text-sm"
                >Frase en Bucle</label
              >
              <button
                type="button"
                @click="goToCreatePhrase()"
                class="text-xs font-black text-teal-700 hover:underline cursor-pointer"
              >
                + Crear nueva frase
              </button>
            </div>
            <select
              v-model="challengeForm.target_phrase"
              class="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold"
            >
              <option value="">Selecciona una frase...</option>
              <option v-for="p in phrases" :key="p.id" :value="p.id">
                {{ p.sentence_meaning || p.glosses || p.id }}
              </option>
            </select>
          </div>

          <div class="flex flex-col gap-1.5">
            <label class="font-black text-teal-900 text-sm"
              >Aclaración o Curiosidad (solo lectura)</label
            >
            <textarea
              v-model="challengeForm.sentence"
              rows="3"
              placeholder="Escribe la nota cultural, gramatical o curiosidad..."
              class="px-4 py-2 rounded-2xl w-full text-sm font-bold border-2 border-slate-200 bg-gray-50 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <section
            class="p-3.5 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-3"
          >
            <div class="flex items-center justify-between">
              <span class="text-xs font-black text-teal-950 flex items-center gap-1.5">
                <FontAwesomeIcon :icon="faBookOpen" class="text-teal-600" />
                <span>Reproducción en Bucle + Botón Continuar</span>
              </span>
              <button
                type="button"
                @click="toggleCuriosityLoop"
                class="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <FontAwesomeIcon :icon="isPreviewPlaying ? faStop : faPlay" />
                <span>{{ isPreviewPlaying ? "Detener bucle" : "Ver en bucle" }}</span>
              </button>
            </div>

            <div v-if="isPreviewPlaying" class="flex justify-center">
              <div
                class="w-64 aspect-[13/10] rounded-2xl overflow-hidden bg-slate-950 border-2 border-slate-300"
              >
                <video
                  v-if="curiosityVideoUrl"
                  ref="previewVideoEl"
                  :key="curiosityVideoUrl + '_' + currentSequenceIndex"
                  :src="curiosityVideoUrl"
                  autoplay
                  playsinline
                  @ended="onCuriosityVideoEnded"
                  class="w-full h-full object-cover"
                />
                <div
                  v-else
                  class="w-full h-full flex items-center justify-center text-xs font-bold text-slate-400"
                >
                  Sin video asociado
                </div>
              </div>
            </div>

            <div
              class="w-full py-2.5 rounded-xl bg-slate-200/80 text-slate-600 text-xs font-black text-center"
            >
              Continuar (sin comprobación)
            </div>
          </section>
        </template>

        <!-- ========================================================= -->
        <!-- FLUJO SEÑA: OPCIÓN MÚLTIPLE (2 a 4 señas)                  -->
        <!-- ========================================================= -->
        <template
          v-else-if="
            challengeForm.target_type === 'SIGN' &&
            challengeForm.challenge_type === 'QUIZ_MULTIPLE'
          "
        >
          <div
            class="p-3.5 rounded-2xl border-2 border-slate-200 bg-slate-50/60 space-y-2.5"
          >
            <div class="flex justify-between items-center">
              <label class="font-black text-teal-900 text-sm"
                >Seña Principal (Respuesta Correcta)</label
              >
              <button
                type="button"
                @click="goToCreateSign()"
                class="text-xs font-black text-teal-700 hover:underline cursor-pointer"
              >
                + Crear nueva seña
              </button>
            </div>

            <Input
              v-model="signSearchQuery"
              variant="studio"
              placeholder="Buscar seña por glosa o significado..."
            />

            <select
              v-model="challengeForm.target_sign"
              class="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold"
            >
              <option value="">Selecciona la seña correcta...</option>
              <option v-for="s in filteredSigns" :key="s.id" :value="s.id">
                {{ s.gloss }} — {{ s.meaning }}
              </option>
            </select>
          </div>

          <Input
            v-model="challengeForm.sentence"
            variant="studio"
            placeholder="Ej. ¿Qué significa esta seña?"
            required
          >
            Pregunta / Sentence
          </Input>

          <div
            class="p-4 rounded-2xl bg-teal-50/50 border-2 border-teal-100 space-y-3"
          >
            <div class="flex items-center justify-between">
              <h3
                class="font-black text-teal-900 text-xs uppercase tracking-wider"
              >
                Opciones (Mín. 2 • Máx. 4 señas — Imagen de Representación +
                Significado)
              </h3>
              <button
                v-if="challengeForm.quiz_sign_options.length < 4"
                type="button"
                @click="addQuizOption"
                class="text-xs font-black text-teal-700 hover:underline cursor-pointer"
              >
                + Añadir opción
              </button>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                v-for="(opt, idx) in challengeForm.quiz_sign_options"
                :key="idx"
                :class="[
                  'p-3 rounded-2xl border-2 space-y-2 bg-white',
                  idx === 0 ? 'border-emerald-400' : 'border-slate-200',
                ]"
              >
                <div class="flex items-center justify-between">
                  <span
                    class="text-[11px] font-black uppercase"
                    :class="idx === 0 ? 'text-emerald-700' : 'text-slate-600'"
                  >
                    {{
                      idx === 0 ? "Opción Correcta (Auto)" : `Opción ${idx + 1}`
                    }}
                  </span>
                  <button
                    v-if="
                      idx > 0 && challengeForm.quiz_sign_options.length > 2
                    "
                    type="button"
                    @click="removeQuizOption(idx)"
                    class="text-red-500 hover:text-red-700 cursor-pointer"
                  >
                    <FontAwesomeIcon :icon="faTrash" class="text-xs" />
                  </button>
                </div>

                <!-- Vista del cuadro: imagen de representación + significado encima -->
                <div
                  class="relative w-full aspect-[13/10] rounded-xl overflow-hidden bg-slate-900 border border-slate-200"
                >
                  <img
                    v-if="
                      opt.sign_id &&
                      getSignRepresentationUrl(getSignById(opt.sign_id))
                    "
                    :src="getSignRepresentationUrl(getSignById(opt.sign_id))"
                    :alt="getSignById(opt.sign_id)?.meaning || 'Representación'"
                    class="w-full h-full object-cover"
                  />
                  <div
                    v-else
                    class="w-full h-full flex items-center justify-center text-[11px] font-bold text-slate-400 p-2 text-center"
                  >
                    Asocia una seña existente
                  </div>

                  <div
                    v-if="opt.sign_id && getSignById(opt.sign_id)"
                    class="absolute inset-x-1.5 bottom-1.5 bg-slate-950/80 text-white text-center py-1 px-2 rounded-lg text-xs font-black truncate"
                  >
                    {{
                      getSignById(opt.sign_id)?.meaning ||
                      getSignById(opt.sign_id)?.gloss
                    }}
                  </div>
                </div>

                <button
                  type="button"
                  @click="
                    optionPickerIndex = optionPickerIndex === idx ? null : idx
                  "
                  class="w-full py-1.5 px-2.5 rounded-xl bg-slate-100 hover:bg-teal-50 border border-slate-300 text-xs font-black text-teal-900 cursor-pointer"
                >
                  {{
                    opt.sign_id
                      ? `Cambiar seña (${getSignById(opt.sign_id)?.gloss})`
                      : "Asociar seña existente"
                  }}
                </button>

                <div
                  v-if="optionPickerIndex === idx"
                  class="p-2 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5"
                >
                  <input
                    v-model="optionSignSearch"
                    type="text"
                    placeholder="Filtrar seña..."
                    class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                  />
                  <div class="max-h-32 overflow-y-auto space-y-1">
                    <button
                      v-for="s in filteredOptionSigns"
                      :key="s.id"
                      type="button"
                      @click="assignSignToQuizOption(idx, s.id)"
                      class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-teal-100 text-xs font-bold flex justify-between items-center cursor-pointer"
                    >
                      <span class="truncate">{{ s.meaning }}</span>
                      <span class="text-[10px] font-black text-teal-700 ml-2">{{
                        s.gloss
                      }}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- ========================================================= -->
        <!-- FLUJO SEÑA: EMPAREJAMIENTO (2 a 4 parejas)                 -->
        <!-- ========================================================= -->
        <template
          v-else-if="
            challengeForm.target_type === 'SIGN' &&
            challengeForm.challenge_type === 'MATCHING'
          "
        >
          <Input
            v-model="challengeForm.sentence"
            variant="studio"
            placeholder="Ej. Empareja cada seña con su significado"
          >
            Instrucción
          </Input>

          <div
            class="p-4 rounded-2xl bg-teal-50/50 border-2 border-teal-100 space-y-3"
          >
            <div class="flex items-center justify-between">
              <h3
                class="font-black text-teal-900 text-xs uppercase tracking-wider"
              >
                Parejas de Señas (Mín. 2 • Máx. 4)
              </h3>
              <button
                v-if="challengeForm.matching_pairs.length < 4"
                type="button"
                @click="addMatchingPair"
                class="text-xs font-black text-teal-700 hover:underline cursor-pointer"
              >
                + Añadir pareja
              </button>
            </div>

            <div class="space-y-2">
              <div
                v-for="(pair, idx) in challengeForm.matching_pairs"
                :key="idx"
                class="p-2.5 rounded-xl bg-white border border-slate-200 space-y-2"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-black text-teal-950">
                    Pareja {{ idx + 1 }}:
                    {{
                      pair.sign_id && getSignById(pair.sign_id)
                        ? `${getSignById(pair.sign_id).gloss} → ${getSignById(pair.sign_id).meaning}`
                        : "Sin seña asociada"
                    }}
                  </span>
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      @click="
                        pairPickerIndex = pairPickerIndex === idx ? null : idx
                      "
                      class="text-xs font-black text-teal-700 hover:underline cursor-pointer"
                    >
                      {{ pair.sign_id ? "Cambiar" : "Asociar seña" }}
                    </button>
                    <button
                      v-if="challengeForm.matching_pairs.length > 2"
                      type="button"
                      @click="removeMatchingPair(idx)"
                      class="text-red-500 hover:text-red-700 cursor-pointer"
                    >
                      <FontAwesomeIcon :icon="faTrash" class="text-xs" />
                    </button>
                  </div>
                </div>

                <div
                  v-if="pairPickerIndex === idx"
                  class="p-2 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5"
                >
                  <input
                    v-model="pairSignSearch"
                    type="text"
                    placeholder="Buscar seña..."
                    class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                  />
                  <div class="max-h-32 overflow-y-auto space-y-1">
                    <button
                      v-for="s in filteredPairSigns"
                      :key="s.id"
                      type="button"
                      @click="assignSignToMatchingPair(idx, s.id)"
                      class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-teal-100 text-xs font-bold flex justify-between items-center cursor-pointer"
                    >
                      <span class="truncate">{{ s.meaning }}</span>
                      <span class="text-[10px] font-black text-teal-700 ml-2">{{
                        s.gloss
                      }}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Vista Previa: Botones Play a la Izquierda, Significados Mezclados a la Derecha -->
            <div
              v-if="validMatchingPairs.length >= 2"
              class="pt-3 border-t border-teal-200/70 space-y-2.5"
            >
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-black text-teal-950"
                  >Vista Previa (Play Izquierda ↔ Significado Derecha)</span
                >
                <button
                  type="button"
                  @click="matchingShuffleSeed++"
                  class="px-2.5 py-1 rounded-lg bg-white border border-teal-300 text-[11px] font-black text-teal-800 flex items-center gap-1 cursor-pointer"
                >
                  <FontAwesomeIcon :icon="faShuffle" />
                  <span>Mezclar significados</span>
                </button>
              </div>

              <div class="grid grid-cols-2 gap-2.5">
                <!-- Columna Izquierda: Botones Play -->
                <div class="space-y-2">
                  <button
                    v-for="item in validMatchingPairs"
                    :key="item.sign.id"
                    type="button"
                    @click="playMatchingSignVideo(item.sign.id)"
                    :class="[
                      'w-full py-2.5 px-3 rounded-xl border-2 text-xs font-black flex items-center justify-between cursor-pointer transition-colors',
                      activeMatchingSignId === item.sign.id
                        ? 'bg-teal-600 text-white border-teal-700'
                        : 'bg-white text-teal-950 border-slate-300 hover:border-teal-500',
                    ]"
                  >
                    <span>Seña {{ item.pairIndex + 1 }}</span>
                    <FontAwesomeIcon
                      :icon="
                        activeMatchingSignId === item.sign.id ? faStop : faPlay
                      "
                    />
                  </button>
                </div>

                <!-- Columna Derecha: Significados (shuffled) -->
                <div class="space-y-2">
                  <div
                    v-for="m in shuffledMatchingMeanings"
                    :key="m.signId"
                    class="w-full py-2.5 px-3 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold text-slate-800 flex items-center justify-center text-center min-h-[42px]"
                  >
                    {{ m.meaning }}
                  </div>
                </div>
              </div>

              <div
                v-if="activeMatchingSignId && getSignById(activeMatchingSignId)"
                class="flex justify-center pt-1"
              >
                <div
                  class="w-56 aspect-[13/10] rounded-xl overflow-hidden bg-slate-950 border-2 border-teal-500 relative"
                >
                  <video
                    :key="activeMatchingSignId"
                    :src="getSignVideoUrl(getSignById(activeMatchingSignId))"
                    autoplay
                    playsinline
                    @ended="activeMatchingSignId = null"
                    class="w-full h-full object-cover"
                  />
                  <span
                    class="absolute bottom-1.5 inset-x-1.5 bg-slate-950/80 text-white text-center py-0.5 rounded text-[10px] font-black"
                  >
                    {{ getSignById(activeMatchingSignId)?.gloss }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- ========================================================= -->
        <!-- FLUJO FRASE: COMPLETAR CON GLOSA FALTANTE / ORDENAR GLOSAS -->
        <!-- ========================================================= -->
        <template
          v-else-if="
            challengeForm.target_type === 'PHRASE' &&
            ['FILL_GLOSS', 'ORDER_GLOSS'].includes(
              challengeForm.challenge_type,
            )
          "
        >
          <div
            class="p-3.5 rounded-2xl border-2 border-slate-200 bg-slate-50/60 space-y-2.5"
          >
            <div class="flex justify-between items-center">
              <label class="font-black text-teal-900 text-sm"
                >Frase Base</label
              >
              <button
                type="button"
                @click="goToCreatePhrase()"
                class="text-xs font-black text-teal-700 hover:underline cursor-pointer"
              >
                + Crear nueva frase
              </button>
            </div>

            <Input
              v-model="phraseSearchQuery"
              variant="studio"
              placeholder="Buscar frase por significado o glosas..."
            />

            <select
              v-model="challengeForm.target_phrase"
              class="w-full px-3 py-2 rounded-xl border-2 border-slate-200 bg-white text-xs font-bold"
            >
              <option value="">Selecciona una frase...</option>
              <option v-for="p in filteredPhrases" :key="p.id" :value="p.id">
                {{ p.sentence_meaning || p.glosses || p.id }}
              </option>
            </select>
          </div>

          <Input
            v-model="challengeForm.sentence"
            variant="studio"
            :placeholder="
              challengeForm.challenge_type === 'FILL_GLOSS'
                ? 'Ej. Completa la frase con la glosa faltante'
                : 'Ej. Ordena las glosas según la frase'
            "
          >
            Enunciado
          </Input>

          <div
            class="p-4 rounded-2xl bg-teal-50/50 border-2 border-teal-100 space-y-3"
          >
            <div class="flex items-center justify-between">
              <h3
                class="font-black text-teal-900 text-xs uppercase tracking-wider"
              >
                Glosas Modulares de la Frase
              </h3>
              <button
                type="button"
                @click="addGlossToken"
                class="text-xs font-black text-teal-700 hover:underline cursor-pointer"
              >
                + Glosa
              </button>
            </div>

            <div class="flex flex-wrap gap-2">
              <div
                v-for="(tok, idx) in challengeForm.gloss_tokens"
                :key="idx"
                :class="[
                  'flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border-2 bg-white',
                  challengeForm.challenge_type === 'FILL_GLOSS' &&
                  challengeForm.missing_gloss_index === idx
                    ? 'border-amber-500 bg-amber-50'
                    : 'border-slate-200',
                ]"
              >
                <button
                  v-if="challengeForm.challenge_type === 'FILL_GLOSS'"
                  type="button"
                  @click="challengeForm.missing_gloss_index = idx"
                  class="text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 cursor-pointer"
                  title="Marcar como glosa faltante"
                >
                  {{
                    challengeForm.missing_gloss_index === idx
                      ? "FALTANTE"
                      : "Hueco"
                  }}
                </button>
                <input
                  v-model="challengeForm.gloss_tokens[idx]"
                  type="text"
                  placeholder="GLOSA"
                  class="w-24 text-xs font-black uppercase bg-transparent focus:outline-none"
                />
                <button
                  type="button"
                  @click="removeGlossToken(idx)"
                  class="text-red-500 hover:text-red-700 cursor-pointer"
                >
                  <FontAwesomeIcon :icon="faXmark" class="text-xs" />
                </button>
              </div>
            </div>

            <div
              v-if="challengeForm.challenge_type === 'FILL_GLOSS'"
              class="space-y-2 pt-2 border-t border-teal-200/60"
            >
              <div class="flex items-center justify-between">
                <span class="text-xs font-black text-teal-900"
                  >Opciones de Glosas</span
                >
                <button
                  type="button"
                  @click="addGlossChoice"
                  class="text-xs font-black text-teal-700 hover:underline cursor-pointer"
                >
                  + Opción de glosa
                </button>
              </div>
              <div class="flex flex-wrap gap-2">
                <div
                  v-for="(ch, cIdx) in challengeForm.gloss_choices"
                  :key="cIdx"
                  class="flex items-center gap-1 bg-white border border-slate-300 rounded-xl px-2 py-1"
                >
                  <input
                    v-model="challengeForm.gloss_choices[cIdx]"
                    type="text"
                    placeholder="GLOSA"
                    class="w-24 text-xs font-black uppercase focus:outline-none"
                  />
                  <button
                    type="button"
                    @click="removeGlossChoice(cIdx)"
                    class="text-red-500 cursor-pointer"
                  >
                    <FontAwesomeIcon :icon="faXmark" class="text-xs" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </template>

        <Input
          v-model="challengeForm.position"
          type="number"
          variant="studio"
          min="1"
          required
        >
          Orden en la Lección
        </Input>

        <div class="pt-2">
          <Button type="submit" variant="studio" class="w-full">
            {{
              isEditingExisting
                ? "Guardar Cambios del Reto"
                : "Añadir Reto a la Lección"
            }}
          </Button>
        </div>
      </form>
    </div>
  </main>
</template>