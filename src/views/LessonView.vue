<script setup>
import { ref, computed, onMounted, watch, nextTick } from "vue";
import { useRoute, useRouter } from "vue-router";
import Button from "@/components/Button.vue";
import pb from "@/services/pb";
import {
  faXmark,
  faCheckCircle,
  faHeart,
  faHeartCrack,
  faHands,
  faPlay,
  faGem,
  faStar,
  faCheck,
  faLightbulb,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { useGamifiedStats } from "@/stores/gamifiedStats";

const { fetchGamifiedStats, loseHeart, rewardLessonCompletion } =
  useGamifiedStats();

const route = useRoute();
const router = useRouter();
const lessonId = route.params.id;

const lesson = ref(null);
const challenges = ref([]);
const signsCatalog = ref([]);
const phrasesCatalog = ref([]);
const isLoading = ref(true);
const currentStep = ref(0);

// 3 vidas por lección; cada 2 fallos en el mismo reto = -1 vida; 0 vidas = -1 vida en dashboard
const lessonLives = ref(3);
const mistakesInCurrentChallenge = ref(0);
const isFailedLesson = ref(false);
const isCompletedLesson = ref(false);
const isSavingProgress = ref(false);
const isPracticeMode = ref(false);
const earnedRewards = ref({ xp: 0, gems: 0 });

// Selección -> Comprobación -> Feedback inmediato
const selectedOption = ref("");
const failedOptions = ref([]);
const shuffledOptions = ref([]);
const feedbackState = ref(null); // null | "correct" | "incorrect" | "info"
const feedbackMessage = ref("");

// MATCHING: 1 solo video que cambia al seleccionar la seña
const selectedLeftKey = ref("");
const matchedKeys = ref([]);
const activeMatchingKey = ref("");
const matchingVideoEl = ref(null);
const shuffledRightMeanings = ref([]);

// REVERSE_QUIZ: 2 videos en bucle
const reverseOptions = ref([]);
const reverseVideoEls = ref([]);

// Secuencia para FRASE
const targetPhraseSigns = ref([]);
const phrasePlayIndex = ref(0);
const phraseVideoEl = ref(null);

// Video para SEÑA
const signVideoEl = ref(null);

const SUPPORTED_TYPES = [
  "DEMO",
  "QUIZ_MULTIPLE",
  "REVERSE_QUIZ",
  "MATCHING",
  "FREE_PRACTICE",
];

const currentChallenge = computed(
  () => challenges.value[currentStep.value] || null,
);

const progressPercent = computed(() => {
  if (challenges.value.length === 0) return 0;
  if (isCompletedLesson.value) return 100;
  return Math.round((currentStep.value / challenges.value.length) * 100);
});

const shuffleArray = (list) => {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

const getSignById = (id) => signsCatalog.value.find((s) => s.id === id) || null;
const getPhraseById = (id) =>
  phrasesCatalog.value.find((p) => p.id === id) || null;

const getRepresentationImageUrl = (sign) => {
  if (!sign) return "";
  const file = sign.representation_image || sign.image;
  if (!file) return "";
  return pb.files.getURL(sign, file);
};

const getVideoUrl = (sign) => {
  if (!sign?.video) return "";
  return pb.files.getURL(sign, sign.video);
};

const targetSignObj = computed(() => {
  if (currentChallenge.value?.target_type !== "SIGN") return null;
  return (
    currentChallenge.value?.expand?.target_sign ||
    getSignById(currentChallenge.value?.target_sign) ||
    null
  );
});

const targetPhraseObj = computed(() => {
  if (currentChallenge.value?.target_type !== "PHRASE") return null;
  return (
    currentChallenge.value?.expand?.target_phrase ||
    getPhraseById(currentChallenge.value?.target_phrase) ||
    null
  );
});

const parsedConfig = computed(() => {
  const raw = currentChallenge.value?.challenge_config;
  if (!raw) {
    return {
      options: [],
      correct_answer: "",
      pairs: [],
      matching_pairs: [],
      quiz_sign_options: [],
      reverse_correct: null,
      reverse_wrong: null,
      non_manual_hint: "",
    };
  }
  try {
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    return {
      options: Array.isArray(data.options)
        ? data.options.filter((o) => String(o).trim() !== "")
        : [],
      correct_answer: data.correct_answer
        ? String(data.correct_answer).trim()
        : "",
      pairs: Array.isArray(data.pairs)
        ? data.pairs.filter((p) => p?.label && p?.match)
        : [],
      matching_pairs: Array.isArray(data.matching_pairs)
        ? data.matching_pairs.filter((p) => p?.sign_id)
        : [],
      quiz_sign_options: Array.isArray(data.quiz_sign_options)
        ? data.quiz_sign_options.filter((o) => o?.sign_id)
        : [],
      reverse_correct: data.reverse_correct || null,
      reverse_wrong: data.reverse_wrong || null,
      non_manual_hint: data.non_manual_hint
        ? String(data.non_manual_hint).trim()
        : "",
    };
  } catch {
    return {
      options: [],
      correct_answer: "",
      pairs: [],
      matching_pairs: [],
      quiz_sign_options: [],
      reverse_correct: null,
      reverse_wrong: null,
      non_manual_hint: "",
    };
  }
});

const effectiveCorrectAnswer = computed(() => {
  if (parsedConfig.value.correct_answer) {
    return parsedConfig.value.correct_answer;
  }
  if (targetSignObj.value) {
    return targetSignObj.value.meaning || targetSignObj.value.gloss || "";
  }
  if (targetPhraseObj.value) {
    return (
      targetPhraseObj.value.sentence_meaning ||
      targetPhraseObj.value.glosses ||
      ""
    );
  }
  return "";
});

const activeNonManualHint = computed(() => {
  if (parsedConfig.value.non_manual_hint) {
    return parsedConfig.value.non_manual_hint;
  }
  return (
    targetSignObj.value?.non_manual_hint ||
    targetPhraseObj.value?.non_manual_hint ||
    ""
  );
});

const activePhraseSign = computed(
  () => targetPhraseSigns.value[phrasePlayIndex.value] || null,
);

const activePhraseVideoUrl = computed(() =>
  getVideoUrl(activePhraseSign.value),
);

// Pares de MATCHING: cada elemento tiene su botón de seña a la izquierda y su significado a la derecha
const matchingItems = computed(() => {
  if (parsedConfig.value.matching_pairs.length > 0) {
    return parsedConfig.value.matching_pairs
      .map((p, idx) => {
        const sign = getSignById(p.sign_id);
        if (!sign) return null;
        return {
          key: `match_${idx}_${sign.id}`,
          label: sign.gloss || `Seña ${idx + 1}`,
          meaning: sign.meaning || sign.gloss,
          videoUrl: getVideoUrl(sign),
        };
      })
      .filter(Boolean);
  }

  if (parsedConfig.value.pairs.length > 0) {
    return parsedConfig.value.pairs.map((p, idx) => {
      const matchedSign = signsCatalog.value.find(
        (s) =>
          s.gloss?.trim().toLowerCase() ===
            String(p.label).trim().toLowerCase() ||
          s.meaning?.trim().toLowerCase() ===
            String(p.match).trim().toLowerCase(),
      );
      return {
        key: `match_${idx}_${p.label}`,
        label: p.label,
        meaning: p.match,
        videoUrl: getVideoUrl(matchedSign),
      };
    });
  }

  const fallbackPool = [
    targetSignObj.value,
    ...signsCatalog.value.filter(
      (s) => s.id !== targetSignObj.value?.id && s.video && s.meaning,
    ),
  ]
    .filter(Boolean)
    .slice(0, 3);

  return fallbackPool.map((sign, idx) => ({
    key: `match_${idx}_${sign.id}`,
    label: sign.gloss || `Seña ${idx + 1}`,
    meaning: sign.meaning || sign.gloss,
    videoUrl: getVideoUrl(sign),
  }));
});

const activeMatchingItem = computed(
  () =>
    matchingItems.value.find((item) => item.key === activeMatchingKey.value) ||
    matchingItems.value[0] ||
    null,
);

const getOptionImageUrl = (optionText) => {
  const label = String(optionText || "")
    .trim()
    .toLowerCase();
  if (!label) return "";
  const match = signsCatalog.value.find(
    (s) =>
      s.meaning?.trim().toLowerCase() === label ||
      s.gloss?.trim().toLowerCase() === label,
  );
  return match ? getRepresentationImageUrl(match) : "";
};

const resolveSlotVideoUrl = (slot) => {
  if (!slot) return "";
  if (slot.target_type === "PHRASE") {
    const phrase = getPhraseById(slot.phrase_id);
    const firstGloss = (phrase?.glosses || "").trim().split(/\s+/)[0];
    const matchSign = signsCatalog.value.find(
      (s) => s.gloss?.trim().toLowerCase() === firstGloss?.toLowerCase(),
    );
    return getVideoUrl(matchSign);
  }
  return getVideoUrl(getSignById(slot.sign_id));
};

const resolveSlotLabel = (slot, fallbackText) => {
  if (!slot) return fallbackText;
  if (slot.target_type === "PHRASE") {
    const phrase = getPhraseById(slot.phrase_id);
    return phrase?.sentence_meaning || phrase?.glosses || fallbackText;
  }
  const sign = getSignById(slot.sign_id);
  return sign?.meaning || sign?.gloss || fallbackText;
};

const startAllVideosLoop = async () => {
  await nextTick();
  const videos = [
    signVideoEl.value,
    phraseVideoEl.value,
    matchingVideoEl.value,
    ...reverseVideoEls.value,
  ].filter(Boolean);

  for (const vid of videos) {
    vid.loop = true;
    vid.autoplay = true;
    vid.playsInline = true;
    try {
      vid.currentTime = 0;
      await vid.play();
    } catch {
      // Evita errores si el navegador bloquea autoplay
    }
  }
};

const buildChallengeChoices = () => {
  const ch = currentChallenge.value;
  if (!ch) return;

  const { options, quiz_sign_options, reverse_correct, reverse_wrong } =
    parsedConfig.value;
  const correctText = effectiveCorrectAnswer.value.trim();

  const uniqueOptions = [];
  const addUnique = (val) => {
    const clean = String(val || "").trim();
    if (!clean) return;
    if (
      !uniqueOptions.some(
        (existing) => existing.toLowerCase() === clean.toLowerCase(),
      )
    ) {
      uniqueOptions.push(clean);
    }
  };

  for (const qOpt of quiz_sign_options) {
    const s = getSignById(qOpt.sign_id);
    addUnique(s?.meaning || s?.gloss || "");
  }

  for (const opt of options) {
    addUnique(opt);
  }

  addUnique(correctText);

  // Rellena con otras señas del catálogo para tener siempre hasta 4 opciones
  for (const s of signsCatalog.value) {
    if (uniqueOptions.length >= 4) break;
    addUnique(s.meaning || s.gloss || "");
  }

  shuffledOptions.value = shuffleArray(uniqueOptions).slice(0, 4);

  if (ch.challenge_type === "MATCHING") {
    const pairs = matchingItems.value;
    shuffledRightMeanings.value = shuffleArray(
      pairs.map((item) => ({
        key: item.key,
        meaning: item.meaning,
      })),
    );
    activeMatchingKey.value = pairs[0]?.key || "";
  } else {
    shuffledRightMeanings.value = [];
    activeMatchingKey.value = "";
  }

  if (ch.challenge_type === "REVERSE_QUIZ") {
    const items = [];
    if (reverse_correct) {
      items.push({
        id: "opt_correct",
        label: resolveSlotLabel(reverse_correct, "Opción A"),
        videoUrl: resolveSlotVideoUrl(reverse_correct),
        isCorrect: true,
      });
    }
    if (reverse_wrong) {
      items.push({
        id: "opt_wrong",
        label: resolveSlotLabel(reverse_wrong, "Opción B"),
        videoUrl: resolveSlotVideoUrl(reverse_wrong),
        isCorrect: false,
      });
    }
    if (items.length === 0 && targetSignObj.value) {
      const distractor = signsCatalog.value.find(
        (s) => s.id !== targetSignObj.value.id && s.video,
      );
      items.push({
        id: "opt_correct",
        label: targetSignObj.value.meaning || targetSignObj.value.gloss,
        videoUrl: getVideoUrl(targetSignObj.value),
        isCorrect: true,
      });
      if (distractor) {
        items.push({
          id: "opt_wrong",
          label: distractor.meaning || distractor.gloss,
          videoUrl: getVideoUrl(distractor),
          isCorrect: false,
        });
      }
    }
    reverseOptions.value = shuffleArray(items);
  } else {
    reverseOptions.value = [];
  }
};

const primaryButtonLabel = computed(() => {
  const ch = currentChallenge.value;
  if (!ch) return "Siguiente";

  if (ch.challenge_type === "FREE_PRACTICE") {
    return currentStep.value + 1 < challenges.value.length
      ? "Continuar"
      : "Finalizar";
  }

  if (feedbackState.value === "incorrect") {
    return "Reintentar";
  }

  if (feedbackState.value === "correct") {
    return currentStep.value + 1 < challenges.value.length
      ? "Siguiente"
      : "Finalizar";
  }

  return "Comprobar ✓";
});

const loadPhraseSigns = async (phraseId) => {
  if (!phraseId) return [];
  const rows = await pb.collection("phrases_orchestration").getFullList({
    filter: `phrase = "${phraseId}"`,
    sort: "position",
    expand: "sign",
  });
  return rows.map((r) => r.expand?.sign).filter(Boolean);
};

const onPhraseVideoEnded = async () => {
  if (phrasePlayIndex.value + 1 < targetPhraseSigns.value.length) {
    phrasePlayIndex.value += 1;
  } else {
    phrasePlayIndex.value = 0;
  }
  await nextTick();
  if (phraseVideoEl.value) {
    phraseVideoEl.value.currentTime = 0;
    phraseVideoEl.value.play?.().catch(() => {});
  }
};

const setupChallengeState = async () => {
  mistakesInCurrentChallenge.value = 0;
  selectedOption.value = "";
  failedOptions.value = [];
  selectedLeftKey.value = "";
  matchedKeys.value = [];
  feedbackState.value = null;
  feedbackMessage.value = "";
  targetPhraseSigns.value = [];
  phrasePlayIndex.value = 0;

  const ch = currentChallenge.value;
  if (ch?.target_type === "PHRASE" && ch.target_phrase) {
    targetPhraseSigns.value = await loadPhraseSigns(ch.target_phrase);
  }

  buildChallengeChoices();
  await startAllVideosLoop();
};

const fetchLessonAndChallenges = async () => {
  isLoading.value = true;
  try {
    const [lessonDoc, challengeRecords, allSigns, allPhrases] =
      await Promise.all([
        pb.collection("lessons").getOne(lessonId),
        pb.collection("challenges").getFullList({
          filter: `lesson_id = "${lessonId}"`,
          sort: "position",
          expand: "target_sign,target_phrase",
        }),
        pb
          .collection("signs")
          .getFullList({ sort: "gloss" })
          .catch(() => []),
        pb
          .collection("phrases")
          .getFullList({ sort: "-created" })
          .catch(() => []),
      ]);

    lesson.value = lessonDoc;
    signsCatalog.value = allSigns;
    phrasesCatalog.value = allPhrases;

    challenges.value = challengeRecords.filter((r) =>
      SUPPORTED_TYPES.includes(r.challenge_type),
    );

    currentStep.value = 0;
    lessonLives.value = 3;
    isFailedLesson.value = false;
    isCompletedLesson.value = false;

    if (challenges.value.length > 0) {
      await setupChallengeState();
    }
  } catch (error) {
    console.error("Error al cargar la lección:", error);
  } finally {
    isLoading.value = false;
  }
};

onMounted(() => {
  fetchGamifiedStats();
  fetchLessonAndChallenges();
});

watch(currentStep, async () => {
  if (!isCompletedLesson.value && !isFailedLesson.value) {
    await setupChallengeState();
  }
});

// Cambia el único reproductor de video de MATCHING al seleccionar una seña
const handleSelectMatchingSign = async (item) => {
  if (feedbackState.value || matchedKeys.value.includes(item.key)) return;
  selectedLeftKey.value = item.key;
  activeMatchingKey.value = item.key;
  await nextTick();
  if (matchingVideoEl.value) {
    matchingVideoEl.value.currentTime = 0;
    matchingVideoEl.value.play?.().catch(() => {});
  }
};

// Cada 2 fallos en el mismo reto = -1 vida en la lección.
// Si se pierden las 3 vidas de la lección = -1 vida en el dashboard.
const registerChallengeMistake = async (detailText = "") => {
  mistakesInCurrentChallenge.value += 1;
  feedbackState.value = "incorrect";

  if (mistakesInCurrentChallenge.value % 2 === 0) {
    lessonLives.value = Math.max(0, lessonLives.value - 1);
    feedbackMessage.value = detailText
      ? `${detailText} (2 fallos en el reto: -1 vida)`
      : "2 fallos en este reto: -1 vida.";

    if (lessonLives.value <= 0) {
      isFailedLesson.value = true;
      await loseHeart(1);
    }
  } else {
    feedbackMessage.value = detailText
      ? `${detailText} (1/2 fallos antes de perder 1 vida)`
      : "Incorrecto (1/2 fallos antes de perder 1 vida).";
  }
};

const handleMatchMeaningSelect = async (rightKey) => {
  if (feedbackState.value || matchedKeys.value.includes(rightKey)) return;

  if (!selectedLeftKey.value) {
    feedbackState.value = "info";
    feedbackMessage.value = "Primero selecciona una seña";
    return;
  }

  if (selectedLeftKey.value === rightKey) {
    matchedKeys.value.push(rightKey);
    selectedLeftKey.value = "";
    feedbackState.value = null;
    feedbackMessage.value = "";
    if (matchedKeys.value.length === matchingItems.value.length) {
      feedbackState.value = "correct";
      feedbackMessage.value = "¡Emparejamiento correcto!";
    }
  } else {
    selectedLeftKey.value = "";
    await registerChallengeMistake("Ese significado no corresponde.");
  }
};

const advanceStepOrFinish = async () => {
  if (currentStep.value + 1 < challenges.value.length) {
    currentStep.value += 1;
  } else {
    isCompletedLesson.value = true;
    await saveLessonProgress();
  }
};

const checkChallengeAnswer = async () => {
  const ch = currentChallenge.value;
  if (!ch) return;

  if (ch.challenge_type === "FREE_PRACTICE") {
    await advanceStepOrFinish();
    return;
  }

  if (ch.challenge_type === "MATCHING") {
    if (matchedKeys.value.length === matchingItems.value.length) {
      feedbackState.value = "correct";
      feedbackMessage.value = "¡Muy bien!";
    } else {
      feedbackState.value = "info";
      feedbackMessage.value = "Empareja todas las señas con su significado";
    }
    return;
  }

  if (ch.challenge_type === "REVERSE_QUIZ") {
    if (!selectedOption.value) {
      feedbackState.value = "info";
      feedbackMessage.value = "Selecciona uno de los videos antes de comprobar";
      return;
    }
    const chosen = reverseOptions.value.find(
      (o) => o.id === selectedOption.value,
    );
    if (chosen?.isCorrect) {
      feedbackState.value = "correct";
      feedbackMessage.value = "¡Correcto!";
    } else {
      if (!failedOptions.value.includes(selectedOption.value)) {
        failedOptions.value.push(selectedOption.value);
      }
      await registerChallengeMistake("Ese video no corresponde.");
    }
    return;
  }

  if (!selectedOption.value) {
    feedbackState.value = "info";
    feedbackMessage.value = "Elige una opción antes de comprobar";
    return;
  }

  const expected = effectiveCorrectAnswer.value.trim().toLowerCase();
  const chosen = selectedOption.value.trim().toLowerCase();

  if (expected && chosen === expected) {
    feedbackState.value = "correct";
    feedbackMessage.value = "¡Muy bien!";
  } else {
    if (!failedOptions.value.includes(selectedOption.value)) {
      failedOptions.value.push(selectedOption.value);
    }
    await registerChallengeMistake(
      effectiveCorrectAnswer.value
        ? `Respuesta correcta: ${effectiveCorrectAnswer.value}`
        : "Respuesta incorrecta",
    );
  }
};

const saveLessonProgress = async () => {
  const userId = pb.authStore.record?.id || pb.authStore.model?.id;
  if (!userId || !lessonId) return;

  isSavingProgress.value = true;
  try {
    const existing = await pb.collection("user_progress").getFullList({
      filter: `user = "${userId}" && lesson = "${lessonId}"`,
    });

    const alreadyCompleted = existing.length > 0;
    isPracticeMode.value = alreadyCompleted;

    if (!alreadyCompleted) {
      await pb.collection("user_progress").create({
        user: userId,
        lesson: lessonId,
      });
    }

    const xpToAward = alreadyCompleted ? 1 : (lesson.value?.xp_reward ?? 10);
    const gemsToAward = alreadyCompleted ? 1 : (lesson.value?.gems_reward ?? 5);

    earnedRewards.value = { xp: xpToAward, gems: gemsToAward };

    await rewardLessonCompletion({
      xpGain: xpToAward,
      gemsGain: gemsToAward,
    });
  } catch (err) {
    console.error("Error al guardar progreso:", err);
  } finally {
    isSavingProgress.value = false;
  }
};

const handleContinue = async () => {
  if (isFailedLesson.value) return;

  if (feedbackState.value === "incorrect") {
    feedbackState.value = null;
    feedbackMessage.value = "";
    selectedOption.value = "";
    await startAllVideosLoop();
    return;
  }

  if (feedbackState.value === "correct") {
    await advanceStepOrFinish();
    return;
  }

  await checkChallengeAnswer();
};

const retryLesson = async () => {
  await fetchLessonAndChallenges();
};
</script>

<template>
  <header
    class="w-full max-w-2xl mx-auto px-4 py-4 max-lg:py-0 border-gray-300 h-15 flex items-center max-lg:shrink-0 max-lg:w-full max-lg:bg-white"
  >
    <button
      type="button"
      @click="router.push('/learning')"
      class="w-9 h-9 rounded-xl flex items-center justify-center text-slate-700 shrink-0 cursor-pointer"
      title="Salir de la lección"
    >
      <FontAwesomeIcon class="text-lg" :icon="faXmark" />
    </button>

    <div class="flex-1 bg-slate-100 h-3 rounded-full overflow-hidden">
      <div
        class="h-full bg-blue-500 transition-all duration-300 rounded-full"
        :style="{ width: `${progressPercent}%` }"
      />
    </div>

    <div
      class="px-2.5 py-1 rounded-xl flex items-center gap-1.5 text-xs font-black text-red-600 shrink-0"
    >
      <FontAwesomeIcon class="text-base" :icon="faHeart" />
      <span class="text-base font-bold">{{ lessonLives }}</span>
    </div>
  </header>

  <main
    class="w-full px-6 overflow-hidden overflow-y-auto max-w-2xl h-full max-lg:max-w-none"
  >
    <div
      v-if="isLoading"
      class="py-16 text-center text-xs font-black text-slate-400"
    >
      Cargando...
    </div>

    <!-- Sin vidas en la lección (-1 vida en el dashboard) -->
    <section
      v-else-if="isFailedLesson"
      class="my-auto bg-red-50/70 border-2 border-red-200 rounded-3xl p-6 text-center space-y-5"
    >
      <div
        class="w-16 h-16 rounded-2xl bg-red-500 text-white mx-auto flex items-center justify-center shadow-md"
      >
        <FontAwesomeIcon :icon="faHeartCrack" class="text-3xl" />
      </div>

      <h1 class="font-black text-xl text-slate-900">
        Sin vidas en la lección (-1 vida en dashboard)
      </h1>

      <div class="space-y-2.5">
        <Button
          type="button"
          variant="primary"
          class="w-full"
          @click="retryLesson"
        >
          Reintentar
        </Button>
        <button
          type="button"
          @click="router.push('/learning')"
          class="w-full py-2.5 rounded-2xl bg-white hover:bg-slate-100 border-2 border-slate-200 text-xs font-black text-slate-700 cursor-pointer"
        >
          Inicio
        </button>
      </div>
    </section>

    <!-- Lección Completada -->
    <section
      v-else-if="isCompletedLesson"
      class="my-auto bg-blue-50/60 border-2 border-blue-200 rounded-3xl p-6 text-center space-y-5"
    >
      <div
        class="w-16 h-16 rounded-2xl bg-blue-500 text-white mx-auto flex items-center justify-center shadow-md"
      >
        <FontAwesomeIcon :icon="faCheckCircle" class="text-3xl" />
      </div>

      <div class="space-y-1">
        <span class="text-xs font-black text-blue-600 uppercase">
          {{ isPracticeMode ? "Práctica" : "Completado" }}
        </span>
        <h1 class="font-black text-xl text-blue-950">
          {{ lesson?.title }}
        </h1>
      </div>

      <div class="flex items-center justify-center gap-3">
        <div
          class="px-4 py-2 rounded-2xl bg-white border-2 border-amber-200 flex items-center gap-2 text-xs font-black text-amber-800"
        >
          <FontAwesomeIcon :icon="faStar" class="text-yellow-500" />
          <span>+{{ earnedRewards.xp }}</span>
        </div>
        <div
          class="px-4 py-2 rounded-2xl bg-white border-2 border-blue-200 flex items-center gap-2 text-xs font-black text-blue-800"
        >
          <FontAwesomeIcon :icon="faGem" class="text-blue-500" />
          <span>+{{ earnedRewards.gems }}</span>
        </div>
      </div>

      <Button
        type="button"
        variant="primary"
        class="w-full"
        :disabled="isSavingProgress"
        @click="router.push('/learning')"
      >
        Continuar
      </Button>
    </section>

    <!-- Reto Activo -->
    <template v-else-if="currentChallenge">
      <div class="space-y-4">
        <p
          v-if="currentChallenge.sentence"
          class="font-black text-base text-blue-950 text-center"
        >
          {{ currentChallenge.sentence }}
        </p>

        <div
          v-if="activeNonManualHint && feedbackState === 'correct'"
          class="p-3 rounded-2xl bg-amber-50 border-2 border-amber-300 flex items-start gap-2.5 text-amber-950"
        >
          <FontAwesomeIcon
            :icon="faLightbulb"
            class="text-amber-500 mt-0.5 shrink-0"
          />
          <div class="text-xs">
            <span class="font-black uppercase block text-[10px] text-amber-700"
              >Expresión no manual sugerida</span
            >
            <span class="font-bold">{{ activeNonManualHint }}</span>
          </div>
        </div>

        <!-- MATCHING: 1 solo reproductor que cambia al pulsar el botón de una seña -->
        <section
          v-if="currentChallenge.challenge_type === 'MATCHING'"
          class="space-y-3"
        >
          <div
            class="w-full aspect-[13/10] rounded-2xl overflow-hidden bg-slate-950 border-2 border-slate-200 relative"
          >
            <video
              v-if="activeMatchingItem?.videoUrl"
              ref="matchingVideoEl"
              :key="activeMatchingItem.key"
              :src="activeMatchingItem.videoUrl"
              autoplay
              loop
              playsinline
              class="w-full h-full object-cover"
            />
            <div
              v-else
              class="w-full h-full flex items-center justify-center text-xs font-bold text-slate-400"
            >
              Selecciona una seña para reproducir el video
            </div>
          </div>

          <div class="flex gap-2.5">
            <!-- Izquierda: botones de señas -->
            <div class="w-1/3 space-y-2">
              <button
                v-for="item in matchingItems"
                :key="'left_' + item.key"
                type="button"
                :disabled="
                  matchedKeys.includes(item.key) || Boolean(feedbackState)
                "
                @click="handleSelectMatchingSign(item)"
                :class="[
                  'w-full px-4 h-[50px] rounded-2xl border-2 text-xs font-black flex items-center justify-center cursor-pointer transition-all',
                  matchedKeys.includes(item.key)
                    ? 'bg-emerald-100 border-emerald-400 text-emerald-800'
                    : selectedLeftKey === item.key
                      ? 'bg-blue-500 border-blue-600 text-white'
                      : 'bg-white border-slate-200 text-slate-800 hover:border-blue-400',
                ]"
              >
                <FontAwesomeIcon :icon="faPlay" class="text-xs" />
              </button>
            </div>

            <!-- Derecha: significados mezclados -->
            <div class="w-3/4 space-y-2">
              <button
                v-for="m in shuffledRightMeanings"
                :key="'right_' + m.key"
                type="button"
                :disabled="
                  matchedKeys.includes(m.key) || Boolean(feedbackState)
                "
                @click="handleMatchMeaningSelect(m.key)"
                :class="[
                  'w-full px-4 h-[50px] rounded-2xl border-2 font-black text-center cursor-pointer transition-all',
                  matchedKeys.includes(m.key)
                    ? 'bg-emerald-100 border-emerald-400 text-emerald-800'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-blue-400',
                ]"
              >
                {{ m.meaning }}
              </button>
            </div>
          </div>
        </section>

        <!-- REVERSE_QUIZ: 2 videos en bucle -->
        <section
          v-else-if="currentChallenge.challenge_type === 'REVERSE_QUIZ'"
          class="flex max-md:flex-col gap-3"
        >
          <button
            v-for="(opt, idx) in reverseOptions"
            :key="opt.id"
            type="button"
            :disabled="Boolean(feedbackState)"
            @click="selectedOption = opt.id"
            :class="[
              'rounded-2xl relative border-2 text-left transition-all cursor-pointer space-y-2 w-full',
              feedbackState === 'incorrect' && failedOptions.includes(opt.id)
                ? 'bg-red-50 border-red-500'
                : feedbackState === 'incorrect' && opt.isCorrect
                  ? 'bg-emerald-50 border-emerald-500'
                  : selectedOption === opt.id
                    ? 'bg-blue-50 border-blue-600 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-blue-400',
            ]"
          >
            <div
              class="w-full aspect-[16/9] rounded-xl overflow-hidden bg-slate-950 relative"
            >
              <video
                v-if="opt.videoUrl"
                :ref="(el) => (reverseVideoEls[idx] = el)"
                :key="opt.videoUrl"
                :src="opt.videoUrl"
                autoplay
                loop
                playsinline
                class="w-full h-full object-cover object-top"
              />
              <div
                v-else
                class="w-full h-full flex items-center justify-center text-xs font-bold text-slate-400"
              >
                Sin video
              </div>
            
                <span
                  v-if="selectedOption === opt.id"
                  class="absolute top-2 right-2 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center"
                >
                  <FontAwesomeIcon :icon="faCheck" class="text-[10px]" />
                </span>
            </div>
          </button>
        </section>

        <!-- Objetivo SEÑA (SIGN) -->
        <section
          v-else-if="currentChallenge.target_type === 'SIGN' && targetSignObj"
          class="bg-white rounded-3xl border-2 border-slate-200 p-3 space-y-3"
        >
          <div
            class="w-full aspect-[13/10] rounded-2xl bg-slate-950 border-2 border-slate-200 overflow-hidden flex items-center justify-center"
          >
            <video
              v-if="getVideoUrl(targetSignObj)"
              ref="signVideoEl"
              :key="getVideoUrl(targetSignObj)"
              :src="getVideoUrl(targetSignObj)"
              autoplay
              loop
              playsinline
              class="w-full h-full object-cover"
            />
            <img
              v-else-if="getRepresentationImageUrl(targetSignObj)"
              :src="getRepresentationImageUrl(targetSignObj)"
              :alt="targetSignObj.meaning"
              class="w-full h-full object-cover"
            />
            <FontAwesomeIcon
              v-else
              :icon="faHands"
              class="text-4xl text-blue-600/50"
            />
          </div>
        </section>

        <!-- Objetivo FRASE (PHRASE) -->
        <section
          v-else-if="currentChallenge.target_type === 'PHRASE'"
          class="bg-white rounded-3xl border-2 border-slate-200 p-3 space-y-3"
        >
          <div
            class="w-full aspect-[13/10] rounded-2xl bg-slate-950 border-2 border-slate-200 overflow-hidden relative"
          >
            <video
              v-if="activePhraseVideoUrl"
              ref="phraseVideoEl"
              :key="activePhraseVideoUrl + '_' + phrasePlayIndex"
              :src="activePhraseVideoUrl"
              autoplay
              loop
              playsinline
              @ended="onPhraseVideoEnded"
              class="w-full h-full object-cover"
            />
            <div
              v-else
              class="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-400 p-4"
            >
              <FontAwesomeIcon :icon="faHands" class="text-3xl" />
              <span class="text-xs font-black text-center">
                {{
                  targetPhraseObj?.glosses ||
                  targetPhraseSigns.map((s) => s.gloss).join(" ") ||
                  "Sin video"
                }}
              </span>
            </div>
          </div>

          <p
            v-if="
              currentChallenge.challenge_type === 'FREE_PRACTICE' &&
              targetPhraseObj?.sentence_meaning
            "
            class="text-xs font-bold text-slate-600 text-center"
          >
            {{ targetPhraseObj.sentence_meaning }}
          </p>
        </section>

        <!-- Múltiples opciones seleccionables para QUIZ_MULTIPLE y DEMO -->
        <div
          v-if="
            ['QUIZ_MULTIPLE', 'DEMO'].includes(
              currentChallenge.challenge_type,
            ) && shuffledOptions.length > 0
          "
          class="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
        >
          <button
            v-for="(opt, idx) in shuffledOptions"
            :key="idx + '_' + opt"
            type="button"
            :disabled="Boolean(feedbackState)"
            @click="selectedOption = opt"
            :class="[
              'w-full p-2.5 rounded-2xl border-2 text-left text-sm font-black transition-all cursor-pointer flex items-center gap-3',
              feedbackState === 'incorrect' && failedOptions.includes(opt)
                ? 'bg-red-500 text-white border-red-600'
                : feedbackState === 'incorrect' &&
                    effectiveCorrectAnswer &&
                    opt.trim().toLowerCase() ===
                      effectiveCorrectAnswer.trim().toLowerCase()
                  ? 'bg-emerald-500 text-white border-emerald-600'
                  : selectedOption === opt
                    ? 'bg-blue-500 text-white border-blue-600 shadow-xs'
                    : 'bg-white text-slate-800 border-slate-200 hover:border-blue-400',
            ]"
          >
            <img
              v-if="getOptionImageUrl(opt)"
              :src="getOptionImageUrl(opt)"
              :alt="opt"
              class="w-12 h-12 rounded-xl object-cover bg-slate-100 shrink-0 border border-black/10"
            />
            <span class="truncate">{{ opt }}</span>
          </button>
        </div>
      </div>

      <!-- Pie inferior: Feedback inmediato + botón Comprobar / Reintentar / Siguiente -->
      <div class="pt-6 space-y-3">
        <div
          v-if="feedbackMessage"
          :class="[
            'p-3 rounded-2xl border-2 text-xs font-black text-center',
            feedbackState === 'correct'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : feedbackState === 'incorrect'
                ? 'bg-red-50 border-red-300 text-red-700'
                : 'bg-amber-50 border-amber-300 text-amber-800',
          ]"
        >
          {{ feedbackMessage }}
        </div>

        <Button
          type="button"
          variant="primary"
          class="w-full"
          @click="handleContinue"
        >
          {{ primaryButtonLabel }}
        </Button>
      </div>
    </template>
  </main>
</template>
