<script setup>
import { ref, computed, onMounted, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import Button from "@/components/Button.vue";
import NonManualHintBanner from "@/components/lesson/NonManualHintBanner.vue";
import MatchingChallenge from "@/components/lesson/MatchingChallenge.vue";
import MultipleQuizChallenge from "@/components/lesson/MultipleQuizChallenge.vue";
import ReverseQuizChallenge from "@/components/lesson/ReverseQuizChallenge.vue";
import CuriosityChallenge from "@/components/lesson/CuriosityChallenge.vue";
import FillGlossChallenge from "@/components/lesson/FillGlossChallenge.vue";
import OrderGlossChallenge from "@/components/lesson/OrderGlossChallenge.vue";
import TriviaChallenge from "@/components/lesson/TriviaChallenge.vue";
import pb from "@/services/pb";
import { resolvePhraseSigns } from "@/utilities/lessonHelpers";
import {
  faXmark,
  faCheckCircle,
  faCircleXmark,
  faHeart,
  faHeartCrack,
  faGem,
  faStar,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { useGamifiedStats } from "@/stores/gamifiedStats";
import clsx from "clsx";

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

// 3 vidas por lección; 1er fallo perdonado; 2do fallo en adelante = -1 vida; 0 vidas = -1 vida en dashboard
const lessonLives = ref(3);
const totalMistakesInLesson = ref(0);
const totalInitialChallenges = ref(0);
const completedUniqueIds = ref(new Set());
const hasQueuedCurrentStep = ref(false);
const isFailedLesson = ref(false);
const isCompletedLesson = ref(false);
const isSavingProgress = ref(false);
const isPracticeMode = ref(false);
const earnedRewards = ref({ xp: 0, gems: 0 });

// Estado global de feedback y referencia al componente de reto activo
const activeChallengeRef = ref(null);
const feedbackState = ref(null); // null | "correct" | "incorrect" | "info"
const feedbackMessage = ref("");
const feedbackDetail = ref("");

// Secuencias de señas para retos basados en frase
const targetPhraseSigns = ref([]);
const reverseSlotSigns = ref({ correct: [], wrong: [] });

const SUPPORTED_TYPES = [
  "DEMO",
  "QUIZ_MULTIPLE",
  "REVERSE_QUIZ",
  "MATCHING",
  "CURIOSITY",
  "FREE_PRACTICE",
  "FILL_GLOSS",
  "ORDER_GLOSS",
  "TRIVIA",
];

const READONLY_CHALLENGE_TYPES = ["CURIOSITY", "FREE_PRACTICE"];

const currentChallenge = computed(
  () => challenges.value[currentStep.value] || null,
);

const isChallengeLocked = computed(() => {
  if (currentChallenge.value?.challenge_type === "MATCHING") {
    return feedbackState.value === "correct";
  }
  return (
    feedbackState.value === "correct" || feedbackState.value === "incorrect"
  );
});

const progressPercent = computed(() => {
  if (totalInitialChallenges.value === 0) return 0;
  if (isCompletedLesson.value) return 100;
  return Math.round(
    (completedUniqueIds.value.size / totalInitialChallenges.value) * 100,
  );
});

const getSignById = (id) => signsCatalog.value.find((s) => s.id === id) || null;
const getPhraseById = (id) =>
  phrasesCatalog.value.find((p) => p.id === id) || null;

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
  const emptyConfig = {
    options: [],
    correct_answer: "",
    pairs: [],
    matching_pairs: [],
    quiz_sign_options: [],
    reverse_correct: null,
    reverse_wrong: null,
    gloss_tokens: [],
    missing_gloss_index: 0,
    gloss_choices: [],
    non_manual_hint: "",
  };

  const raw = currentChallenge.value?.challenge_config;
  if (!raw) return emptyConfig;

  try {
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    return {
      options: Array.isArray(data.options)
        ? data.options.map((o) => String(o ?? "").trim()).filter(Boolean)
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
      gloss_tokens: Array.isArray(data.gloss_tokens)
        ? data.gloss_tokens.map((g) => String(g ?? "").trim()).filter(Boolean)
        : [],
      missing_gloss_index: Number.isFinite(Number(data.missing_gloss_index))
        ? Number(data.missing_gloss_index)
        : 0,
      gloss_choices: Array.isArray(data.gloss_choices)
        ? data.gloss_choices.map((g) => String(g ?? "").trim()).filter(Boolean)
        : [],
      non_manual_hint: data.non_manual_hint
        ? String(data.non_manual_hint).trim()
        : "",
    };
  } catch {
    return emptyConfig;
  }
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

const primaryButtonLabel = computed(() => {
  const ch = currentChallenge.value;
  if (!ch) return "Siguiente";

  if (READONLY_CHALLENGE_TYPES.includes(ch.challenge_type)) {
    return currentStep.value + 1 < challenges.value.length
      ? "Continuar"
      : "Finalizar";
  }

  if (feedbackState.value === "incorrect") {
    if (ch.challenge_type === "MATCHING") {
      return "Comprobar";
    }
    return "Siguiente";
  }

  if (feedbackState.value === "correct") {
    return currentStep.value + 1 < challenges.value.length
      ? "Siguiente"
      : "Finalizar";
  }

  return "Comprobar";
});

const loadPhraseSigns = async (phraseId) => {
  if (!phraseId) return [];
  try {
    const rows = await pb.collection("phrases_orchestration").getFullList({
      filter: `phrase = "${phraseId}"`,
      sort: "position",
      expand: "sign",
    });
    return rows.map((r) => r.expand?.sign).filter(Boolean);
  } catch {
    return [];
  }
};

const setupChallengeState = async () => {
  hasQueuedCurrentStep.value = false;
  feedbackState.value = null;
  feedbackMessage.value = "";
  feedbackDetail.value = "";
  targetPhraseSigns.value = [];
  reverseSlotSigns.value = { correct: [], wrong: [] };

  const ch = currentChallenge.value;
  if (!ch) return;

  if (
    ch.target_type === "PHRASE" ||
    ["FILL_GLOSS", "ORDER_GLOSS"].includes(ch.challenge_type)
  ) {
    const orchestrated = ch.target_phrase
      ? await loadPhraseSigns(ch.target_phrase)
      : [];
    targetPhraseSigns.value = resolvePhraseSigns(
      orchestrated,
      targetPhraseObj.value,
      signsCatalog.value,
      parsedConfig.value.gloss_tokens,
    );
  }

  if (ch.challenge_type === "REVERSE_QUIZ") {
    const { reverse_correct, reverse_wrong } = parsedConfig.value;
    const [correctSeq, wrongSeq] = await Promise.all([
      reverse_correct?.target_type === "PHRASE" && reverse_correct?.phrase_id
        ? loadPhraseSigns(reverse_correct.phrase_id)
        : Promise.resolve([]),
      reverse_wrong?.target_type === "PHRASE" && reverse_wrong?.phrase_id
        ? loadPhraseSigns(reverse_wrong.phrase_id)
        : Promise.resolve([]),
    ]);
    reverseSlotSigns.value = {
      correct: correctSeq,
      wrong: wrongSeq,
    };
  }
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

    const initialChallenges = challengeRecords
      .filter((r) => SUPPORTED_TYPES.includes(r.challenge_type))
      .map((r, idx) => ({
        ...r,
        _uid: r.id || `challenge_${idx}`,
      }));

    challenges.value = initialChallenges;
    totalInitialChallenges.value = initialChallenges.length;
    completedUniqueIds.value = new Set();

    currentStep.value = 0;
    lessonLives.value = 3;
    totalMistakesInLesson.value = 0;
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

// El primer fallo en la lección se perdona; a partir del segundo fallo, cada error quita 1 vida.
// Si se pierden las 3 vidas de la lección = -1 vida en el dashboard.
const registerLessonMistake = async (detailText = "") => {
  totalMistakesInLesson.value += 1;
  feedbackState.value = "incorrect";
  feedbackMessage.value = "Eso es incorrecto";
  feedbackDetail.value = detailText;

  if (totalMistakesInLesson.value >= 2) {
    lessonLives.value = Math.max(0, lessonLives.value - 1);

    if (lessonLives.value <= 0) {
      isFailedLesson.value = true;
      await loseHeart(1);
    }
  }
};

const markCurrentChallengeCompleted = () => {
  const uid = currentChallenge.value?._uid;
  if (!uid) return;
  const nextSet = new Set(completedUniqueIds.value);
  nextSet.add(uid);
  completedUniqueIds.value = nextSet;
};

const handleChallengeCorrect = () => {
  markCurrentChallengeCompleted();
  feedbackState.value = "correct";
  feedbackMessage.value = "Bien hecho";
  feedbackDetail.value = "";
};

const handleChallengeIncorrect = async (detailText = "") => {
  const ch = currentChallenge.value;
  await registerLessonMistake(detailText);

  // Todos los retos excepto MATCHING se re-encolan al fallar para aparecer más adelante
  if (
    ch &&
    ch.challenge_type !== "MATCHING" &&
    !hasQueuedCurrentStep.value &&
    !isFailedLesson.value
  ) {
    hasQueuedCurrentStep.value = true;
    challenges.value.push({ ...ch });
  }
};

const handleChallengeInfo = (message = "") => {
  feedbackState.value = "info";
  feedbackMessage.value = message;
  feedbackDetail.value = "";
};

const clearInfoFeedback = () => {
  const isMatchingTransientError =
    currentChallenge.value?.challenge_type === "MATCHING" &&
    feedbackState.value === "incorrect";

  if (feedbackState.value === "info" || isMatchingTransientError) {
    feedbackState.value = null;
    feedbackMessage.value = "";
    feedbackDetail.value = "";
  }
};

const advanceStepOrFinish = async () => {
  if (currentStep.value + 1 < challenges.value.length) {
    feedbackState.value = null;
    feedbackMessage.value = "";
    feedbackDetail.value = "";
    targetPhraseSigns.value = [];
    reverseSlotSigns.value = { correct: [], wrong: [] };
    currentStep.value += 1;
  } else {
    isCompletedLesson.value = true;
    await saveLessonProgress();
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

  const ch = currentChallenge.value;
  if (ch && READONLY_CHALLENGE_TYPES.includes(ch.challenge_type)) {
    markCurrentChallengeCompleted();
    await advanceStepOrFinish();
    return;
  }

  if (feedbackState.value === "incorrect") {
    if (ch?.challenge_type === "MATCHING") {
      await activeChallengeRef.value?.checkAnswer?.();
      return;
    }
    await advanceStepOrFinish();
    return;
  }

  if (feedbackState.value === "correct") {
    await advanceStepOrFinish();
    return;
  }

  await activeChallengeRef.value?.checkAnswer?.();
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
    class="w-full px-6 overflow-hidden overflow-y-auto max-w-2xl mx-auto h-full max-lg:max-w-none"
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
        Sin vidas en la lección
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
        <Button
          type="button"
          variant="secondary"
          @click="router.push('/learning')"
          class="w-full"
        >
          Inicio
        </Button>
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
          v-if="
            currentChallenge.sentence &&
            currentChallenge.challenge_type !== 'CURIOSITY'
          "
          class="font-black text-base text-blue-950 text-center"
        >
          {{ currentChallenge.sentence }}
        </p>

        <NonManualHintBanner
          v-if="
            activeNonManualHint &&
            feedbackState === 'correct' &&
            currentChallenge.challenge_type !== 'CURIOSITY'
          "
          :hint="activeNonManualHint"
        />

        <!-- Emparejamiento (MATCHING) -->
        <MatchingChallenge
          v-if="currentChallenge.challenge_type === 'MATCHING'"
          ref="activeChallengeRef"
          :key="(currentChallenge.id || currentStep) + '_matching'"
          :challenge="currentChallenge"
          :parsed-config="parsedConfig"
          :target-sign="targetSignObj"
          :signs-catalog="signsCatalog"
          :feedback-state="feedbackState"
          :is-locked="isChallengeLocked"
          @correct="handleChallengeCorrect"
          @incorrect="handleChallengeIncorrect"
          @info="handleChallengeInfo"
          @clear-info="clearInfoFeedback"
        />

        <!-- Opción Múltiple Inversa (REVERSE_QUIZ) -->
        <ReverseQuizChallenge
          v-else-if="currentChallenge.challenge_type === 'REVERSE_QUIZ'"
          ref="activeChallengeRef"
          :key="(currentChallenge.id || currentStep) + '_reverse'"
          :challenge="currentChallenge"
          :parsed-config="parsedConfig"
          :target-sign="targetSignObj"
          :signs-catalog="signsCatalog"
          :phrases-catalog="phrasesCatalog"
          :reverse-slot-signs="reverseSlotSigns"
          :feedback-state="feedbackState"
          :is-locked="isChallengeLocked"
          @correct="handleChallengeCorrect"
          @incorrect="handleChallengeIncorrect"
          @info="handleChallengeInfo"
          @clear-info="clearInfoFeedback"
        />

        <!-- Aclaración o Curiosidad (CURIOSITY / FREE_PRACTICE) -->
        <CuriosityChallenge
          v-else-if="
            READONLY_CHALLENGE_TYPES.includes(currentChallenge.challenge_type)
          "
          ref="activeChallengeRef"
          :key="(currentChallenge.id || currentStep) + '_curiosity'"
          :challenge="currentChallenge"
          :target-sign="targetSignObj"
          :target-phrase="targetPhraseObj"
          :phrase-signs="targetPhraseSigns"
          :non-manual-hint="activeNonManualHint"
          @advance="advanceStepOrFinish"
        />

        <!-- Completar Frase con Glosa Faltante (FILL_GLOSS) -->
        <FillGlossChallenge
          v-else-if="currentChallenge.challenge_type === 'FILL_GLOSS'"
          ref="activeChallengeRef"
          :key="(currentChallenge.id || currentStep) + '_fill_gloss'"
          :challenge="currentChallenge"
          :parsed-config="parsedConfig"
          :target-phrase="targetPhraseObj"
          :phrase-signs="targetPhraseSigns"
          :signs-catalog="signsCatalog"
          :feedback-state="feedbackState"
          :is-locked="isChallengeLocked"
          @correct="handleChallengeCorrect"
          @incorrect="handleChallengeIncorrect"
          @info="handleChallengeInfo"
          @clear-info="clearInfoFeedback"
        />

        <!-- Ordenar las Glosas (ORDER_GLOSS) -->
        <OrderGlossChallenge
          v-else-if="currentChallenge.challenge_type === 'ORDER_GLOSS'"
          ref="activeChallengeRef"
          :key="(currentChallenge.id || currentStep) + '_order_gloss'"
          :challenge="currentChallenge"
          :parsed-config="parsedConfig"
          :target-phrase="targetPhraseObj"
          :phrase-signs="targetPhraseSigns"
          :feedback-state="feedbackState"
          :is-locked="isChallengeLocked"
          @correct="handleChallengeCorrect"
          @incorrect="handleChallengeIncorrect"
          @info="handleChallengeInfo"
          @clear-info="clearInfoFeedback"
        />

        <!-- Trivia Independiente (TRIVIA) -->
        <TriviaChallenge
          v-else-if="currentChallenge.challenge_type === 'TRIVIA'"
          ref="activeChallengeRef"
          :key="(currentChallenge.id || currentStep) + '_trivia'"
          :challenge="currentChallenge"
          :parsed-config="parsedConfig"
          :feedback-state="feedbackState"
          :is-locked="isChallengeLocked"
          @correct="handleChallengeCorrect"
          @incorrect="handleChallengeIncorrect"
          @info="handleChallengeInfo"
          @clear-info="clearInfoFeedback"
        />

        <!-- Opción Múltiple (QUIZ_MULTIPLE / DEMO) -->
        <MultipleQuizChallenge
          v-else
          ref="activeChallengeRef"
          :key="(currentChallenge.id || currentStep) + '_multiple'"
          :challenge="currentChallenge"
          :parsed-config="parsedConfig"
          :target-sign="targetSignObj"
          :target-phrase="targetPhraseObj"
          :phrase-signs="targetPhraseSigns"
          :signs-catalog="signsCatalog"
          :feedback-state="feedbackState"
          :is-locked="isChallengeLocked"
          @correct="handleChallengeCorrect"
          @incorrect="handleChallengeIncorrect"
          @info="handleChallengeInfo"
          @clear-info="clearInfoFeedback"
        />
      </div>
    </template>
  </main>

  <!-- Pie inferior: Feedback inmediato + botón Comprobar / Reintentar / Siguiente -->
  <div
    :class="
      clsx(' shrink-0 flex flex-col py-2', {
        'bg-emerald-50 border-emerald-300 text-emerald-800':
          feedbackState === 'correct',
        'bg-red-50 border-red-300 text-red-700': feedbackState === 'incorrect',
        'bg-amber-50 border-amber-300 text-amber-800': feedbackState === 'info',
      })
    "
  >
    <div class="w-full mx-auto max-w-2xl px-4">
      <div
        v-if="feedbackMessage"
        :class="['p-2 text-xs font-black text-center space-y-1']"
      >
        <div class="flex items-center justify-center gap-1.5">
          <FontAwesomeIcon
            v-if="feedbackState === 'correct'"
            :icon="faCheckCircle"
            class="text-sm"
          />
          <FontAwesomeIcon
            v-else-if="feedbackState === 'incorrect'"
            :icon="faCircleXmark"
            class="text-sm"
          />
          <span>{{ feedbackMessage }}</span>
        </div>
        <p v-if="feedbackDetail" class="text-xs font-bold">
          {{ feedbackDetail }}
        </p>
      </div>

      <Button
        type="button"
        :variant="
          feedbackState === 'correct'
            ? 'studio'
            : feedbackState === 'incorrect'
              ? 'danger'
              : 'primary'
        "
        class="w-full"
        @click="handleContinue"
      >
        {{ primaryButtonLabel }}
      </Button>
    </div>
  </div>
</template>
