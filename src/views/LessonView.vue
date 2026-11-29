<script setup>
import { ref, computed, onMounted, watch, nextTick } from "vue";
import { useRoute, useRouter } from "vue-router";
import Button from "@/components/Button.vue";
import BottomSheet from "@/components/BottomSheet.vue";
import pb from "@/services/pb";
import {
  faArrowLeft,
  faCheckCircle,
  faHeart,
  faHeartCrack,
  faHands,
  faPlay,
  faGem,
  faStar,
  faEye,
  faFaceSmile,
  faCheck,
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
const isLoading = ref(true);
const currentStep = ref(0);

// Vidas de la lección y estado final
const lessonLives = ref(3);
const isFailedLesson = ref(false);
const isCompletedLesson = ref(false);
const isSavingProgress = ref(false);
const isPracticeMode = ref(false);
const earnedRewards = ref({ xp: 0, gems: 0 });

// Estado del reto actual
const selectedOption = ref("");
const failedOption = ref("");
const shuffledOptions = ref([]);
const feedbackState = ref(null); // null | "correct" | "incorrect" | "info"
const feedbackMessage = ref("");

// Tareas visuales en DEMO (con iconos + etiqueta corta)
const demoTasks = ref({
  watched: false,
  face: false,
  practiced: false,
});

// Secuencia cuando el objetivo es una FRASE
const targetPhraseSigns = ref([]);
const phrasePlayIndex = ref(0);

// BottomSheet para reproducir video de seña o frase
const isMediaSheetOpen = ref(false);
const mediaSheetTitle = ref("");
const mediaSheetSigns = ref([]);
const sheetPlayIndex = ref(0);
const sheetVideoEl = ref(null);

const currentChallenge = computed(
  () => challenges.value[currentStep.value] || null,
);

const isDemoChallenge = computed(
  () => currentChallenge.value?.challenge_type === "DEMO",
);

const progressPercent = computed(() => {
  if (challenges.value.length === 0) return 0;
  if (isCompletedLesson.value) return 100;
  return Math.round((currentStep.value / challenges.value.length) * 100);
});

const parsedConfig = computed(() => {
  const raw = currentChallenge.value?.challenge_config;
  if (!raw) return { options: [], correct_answer: "" };
  try {
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    return {
      options: Array.isArray(data.options)
        ? data.options.filter((o) => String(o).trim() !== "")
        : [],
      correct_answer: data.correct_answer
        ? String(data.correct_answer).trim()
        : "",
    };
  } catch {
    return { options: [], correct_answer: "" };
  }
});

const shuffleArray = (list) => {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

const buildShuffledOptions = () => {
  const { options, correct_answer } = parsedConfig.value;
  const combined = [...options];

  if (
    correct_answer &&
    !combined.some(
      (item) =>
        String(item).trim().toLowerCase() === correct_answer.toLowerCase(),
    )
  ) {
    combined.push(correct_answer);
  }

  shuffledOptions.value = shuffleArray(combined);
};

const targetSignObj = computed(() => {
  if (currentChallenge.value?.target_type !== "SIGN") return null;
  return currentChallenge.value?.expand?.target_sign || null;
});

const targetPhraseObj = computed(() => {
  if (currentChallenge.value?.target_type !== "PHRASE") return null;
  return currentChallenge.value?.expand?.target_phrase || null;
});

const areDemoTasksDone = computed(() => {
  if (currentChallenge.value?.challenge_type !== "DEMO") return true;
  return (
    demoTasks.value.watched &&
    demoTasks.value.face &&
    demoTasks.value.practiced
  );
});

const primaryButtonLabel = computed(() => {
  const ch = currentChallenge.value;
  if (!ch) return "Siguiente";

  if (feedbackState.value === "incorrect") {
    return "Reintentar";
  }

  if (ch.challenge_type === "DEMO") {
    return currentStep.value + 1 < challenges.value.length
      ? "Siguiente"
      : "Finalizar";
  }

  if (feedbackState.value === "correct") {
    return currentStep.value + 1 < challenges.value.length
      ? "Siguiente"
      : "Finalizar";
  }

  return "Comprobar";
});

const getRepresentationImageUrl = (sign) => {
  if (!sign?.representation_image) return "";
  return pb.files.getURL(sign, sign.representation_image);
};

const getVideoUrl = (sign) => {
  if (!sign?.video) return "";
  return pb.files.getURL(sign, sign.video);
};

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

// Reproduce desde el inicio el video dentro del BottomSheet
const playSheetFromStart = async () => {
  await nextTick();
  const el = sheetVideoEl.value;
  if (!el) return;
  try {
    el.pause();
    el.currentTime = 0;
    await el.play();
  } catch {
    // Evita errores si el navegador pausa o cambia de src
  }
};

const loadPhraseSigns = async (phraseId) => {
  if (!phraseId) return [];
  const rows = await pb.collection("phrases_orchestration").getFullList({
    filter: `phrase = "${phraseId}"`,
    sort: "position",
    expand: "sign",
  });
  return rows.map((r) => r.expand?.sign).filter(Boolean);
};

// Abre el BottomSheet con la seña o secuencia de frase y reproduce desde el inicio
const openMediaSheet = async (markWatched = false) => {
  const ch = currentChallenge.value;
  if (!ch) return;

  const isDemo = ch.challenge_type === "DEMO";

  if (markWatched && isDemo) {
    demoTasks.value.watched = true;
  }

  if (ch.target_type === "SIGN" && targetSignObj.value) {
    mediaSheetTitle.value = isDemo
      ? targetSignObj.value.meaning || targetSignObj.value.gloss || "Seña"
      : "Video";
    mediaSheetSigns.value = [targetSignObj.value];
    sheetPlayIndex.value = 0;
    isMediaSheetOpen.value = true;
    await playSheetFromStart();
  } else if (ch.target_type === "PHRASE" && ch.target_phrase) {
    const seq =
      targetPhraseSigns.value.length > 0
        ? targetPhraseSigns.value
        : await loadPhraseSigns(ch.target_phrase);
    targetPhraseSigns.value = seq;
    mediaSheetTitle.value = isDemo
      ? targetPhraseObj.value?.sentence_meaning || "Frase en LSV"
      : "Video";
    mediaSheetSigns.value = seq;
    sheetPlayIndex.value = 0;
    isMediaSheetOpen.value = true;
    await playSheetFromStart();
  }
};

const setupChallengeState = async () => {
  selectedOption.value = "";
  failedOption.value = "";
  feedbackState.value = null;
  feedbackMessage.value = "";
  targetPhraseSigns.value = [];
  phrasePlayIndex.value = 0;
  demoTasks.value = {
    watched: false,
    face: false,
    practiced: false,
  };

  buildShuffledOptions();

  const ch = currentChallenge.value;
  if (ch?.target_type === "PHRASE" && ch.target_phrase) {
    targetPhraseSigns.value = await loadPhraseSigns(ch.target_phrase);
  }
};

const fetchLessonAndChallenges = async () => {
  isLoading.value = true;
  try {
    const [lessonDoc, challengeRecords, allSigns] = await Promise.all([
      pb.collection("lessons").getOne(lessonId),
      pb.collection("challenges").getFullList({
        filter: `lesson_id = "${lessonId}"`,
        sort: "position",
        expand: "target_sign,target_phrase",
      }),
      pb.collection("signs").getFullList({ sort: "gloss" }).catch(() => []),
    ]);

    lesson.value = lessonDoc;
    signsCatalog.value = allSigns;

    const supportedTypes = ["DEMO", "QUIZ_MULTIPLE", "REVERSE_QUIZ"];
    challenges.value = challengeRecords.filter((r) =>
      supportedTypes.includes(r.challenge_type),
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

const activeSheetSign = computed(
  () => mediaSheetSigns.value[sheetPlayIndex.value] || null,
);

const onSheetVideoEnded = async () => {
  if (currentChallenge.value?.challenge_type === "DEMO") {
    demoTasks.value.watched = true;
  }
  if (sheetPlayIndex.value + 1 < mediaSheetSigns.value.length) {
    sheetPlayIndex.value += 1;
    await playSheetFromStart();
  }
};

watch(isMediaSheetOpen, (open) => {
  if (!open && sheetVideoEl.value) {
    sheetVideoEl.value.pause();
  }
});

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

  if (ch.challenge_type === "DEMO") {
    if (!areDemoTasksDone.value) {
      feedbackState.value = "info";
      feedbackMessage.value = "Completa los 3 pasos";
      return;
    }
    feedbackState.value = "correct";
    feedbackMessage.value = "¡Muy bien!";
    await advanceStepOrFinish();
    return;
  }

  if (!selectedOption.value) {
    feedbackState.value = "info";
    feedbackMessage.value = "Elige una opción";
    return;
  }

  const expected = parsedConfig.value.correct_answer.toLowerCase();
  const chosen = selectedOption.value.trim().toLowerCase();

  if (expected && chosen === expected) {
    failedOption.value = "";
    feedbackState.value = "correct";
    feedbackMessage.value = "¡Muy bien!";
  } else {
    failedOption.value = selectedOption.value;
    lessonLives.value = Math.max(0, lessonLives.value - 1);
    feedbackState.value = "incorrect";
    feedbackMessage.value = parsedConfig.value.correct_answer
      ? `Correcta: ${parsedConfig.value.correct_answer}`
      : "Inténtalo de nuevo";

    if (lessonLives.value <= 0) {
      isFailedLesson.value = true;
      await loseHeart(1);
    }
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
    const gemsToAward = alreadyCompleted
      ? 1
      : (lesson.value?.gems_reward ?? 5);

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
    class="w-full max-w-2xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3 border-b border-slate-200 h-16 bg-white sticky top-0 z-20"
  >
    <button
      type="button"
      @click="router.push('/learning')"
      class="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 shrink-0 cursor-pointer"
    >
      <FontAwesomeIcon :icon="faArrowLeft" />
    </button>

    <div class="flex-1 bg-slate-100 h-3 rounded-full overflow-hidden">
      <div
        class="h-full bg-blue-500 transition-all duration-300 rounded-full"
        :style="{ width: `${progressPercent}%` }"
      />
    </div>

    <div
      class="px-2.5 py-1 rounded-xl bg-red-50 border border-red-200 flex items-center gap-1.5 text-xs font-black text-red-600 shrink-0"
    >
      <FontAwesomeIcon :icon="faHeart" />
      <span>{{ lessonLives }}/3</span>
    </div>
  </header>

  <main
    class="w-full max-w-2xl mx-auto min-h-[calc(100svh-4rem)] pb-28 p-4 flex flex-col justify-between bg-white"
  >
    <div
      v-if="isLoading"
      class="py-16 text-center text-xs font-black text-slate-400"
    >
      Cargando...
    </div>

    <!-- Lección Fallida -->
    <section
      v-else-if="isFailedLesson"
      class="my-auto bg-red-50/70 border-2 border-red-200 rounded-3xl p-6 text-center space-y-5"
    >
      <div
        class="w-16 h-16 rounded-2xl bg-red-500 text-white mx-auto flex items-center justify-center shadow-md"
      >
        <FontAwesomeIcon :icon="faHeartCrack" class="text-3xl" />
      </div>

      <h1 class="font-black text-xl text-slate-900">Sin vidas</h1>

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

        <!-- Objetivo: SEÑA (SIGN) -->
        <section
          v-if="currentChallenge.target_type === 'SIGN' && targetSignObj"
          class="bg-white rounded-3xl border-2 border-slate-200 p-4 flex flex-col items-center gap-4"
        >
          <div
            @click="
              openMediaSheet(currentChallenge.challenge_type === 'DEMO')
            "
            class="w-52 aspect-square rounded-3xl bg-slate-100 border-2 border-slate-200 hover:border-blue-500 overflow-hidden flex items-center justify-center cursor-pointer relative transition-all"
            title="Toca para ver el video"
          >
            <img
              v-if="getRepresentationImageUrl(targetSignObj)"
              :src="getRepresentationImageUrl(targetSignObj)"
              :alt="targetSignObj.meaning"
              class="w-full h-full object-cover"
            />
            <FontAwesomeIcon
              v-else
              :icon="faHands"
              class="text-4xl text-blue-600/50"
            />
            <span
              class="absolute bottom-2.5 right-2.5 w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center shadow"
            >
              <FontAwesomeIcon :icon="faPlay" class="text-xs" />
            </span>
          </div>

          <div
            v-if="
              currentChallenge.challenge_type === 'DEMO' ||
              currentChallenge.challenge_type === 'REVERSE_QUIZ'
            "
            class="text-center"
          >
            <span
              v-if="currentChallenge.challenge_type === 'DEMO'"
              class="text-[11px] font-black uppercase px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800"
            >
              {{ targetSignObj.gloss }}
            </span>
            <p class="font-black text-base text-blue-950 mt-1">
              {{ targetSignObj.meaning }}
            </p>
          </div>

          <!-- Tareas visuales de DEMO con icono y texto corto -->
          <div
            v-if="currentChallenge.challenge_type === 'DEMO'"
            class="grid grid-cols-3 gap-2.5 w-full pt-1"
          >
            <button
              type="button"
              @click="openMediaSheet(true)"
              :class="[
                'p-3 rounded-2xl border-2 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all',
                demoTasks.watched
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-400',
              ]"
            >
              <FontAwesomeIcon :icon="faEye" class="text-2xl" />
              <span class="text-[11px] font-black">Visto</span>
              <span
                v-if="demoTasks.watched"
                class="w-5 h-5 rounded-full bg-emerald-500 text-white text-[10px] flex items-center justify-center"
              >
                <FontAwesomeIcon :icon="faCheck" />
              </span>
            </button>

            <button
              type="button"
              @click="demoTasks.face = !demoTasks.face"
              :class="[
                'p-3 rounded-2xl border-2 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all',
                demoTasks.face
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-400',
              ]"
            >
              <FontAwesomeIcon :icon="faFaceSmile" class="text-2xl" />
              <span class="text-[11px] font-black">Imitado</span>
              <span
                v-if="demoTasks.face"
                class="w-5 h-5 rounded-full bg-emerald-500 text-white text-[10px] flex items-center justify-center"
              >
                <FontAwesomeIcon :icon="faCheck" />
              </span>
            </button>

            <button
              type="button"
              @click="demoTasks.practiced = !demoTasks.practiced"
              :class="[
                'p-3 rounded-2xl border-2 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all',
                demoTasks.practiced
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-400',
              ]"
            >
              <FontAwesomeIcon :icon="faHands" class="text-2xl" />
              <span class="text-[11px] font-black">Practicado</span>
              <span
                v-if="demoTasks.practiced"
                class="w-5 h-5 rounded-full bg-emerald-500 text-white text-[10px] flex items-center justify-center"
              >
                <FontAwesomeIcon :icon="faCheck" />
              </span>
            </button>
          </div>
        </section>

        <!-- Objetivo: FRASE (PHRASE) -->
        <section
          v-else-if="currentChallenge.target_type === 'PHRASE'"
          class="bg-white rounded-3xl border-2 border-slate-200 p-4 flex flex-col items-center gap-4"
        >
          <div
            @click="
              openMediaSheet(currentChallenge.challenge_type === 'DEMO')
            "
            class="w-52 aspect-square rounded-3xl bg-slate-100 border-2 border-blue-400 hover:border-blue-600 overflow-hidden flex flex-col items-center justify-center gap-2 cursor-pointer relative transition-all"
            title="Toca para reproducir secuencia"
          >
            <FontAwesomeIcon
              :icon="faHands"
              class="text-4xl text-blue-600"
            />
            <span class="text-xs font-black text-blue-950 px-3 text-center">
              {{
                targetPhraseObj?.glosses ||
                targetPhraseSigns.map((s) => s.gloss).join(" ")
              }}
            </span>
            <span
              class="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center shadow"
            >
              <FontAwesomeIcon :icon="faPlay" class="text-xs" />
            </span>
          </div>

          <p
            v-if="
              currentChallenge.challenge_type === 'DEMO' &&
              targetPhraseObj?.sentence_meaning
            "
            class="text-sm font-black text-blue-950 text-center"
          >
            {{ targetPhraseObj.sentence_meaning }}
          </p>

          <!-- Tareas visuales de DEMO para frase con icono y texto corto -->
          <div
            v-if="currentChallenge.challenge_type === 'DEMO'"
            class="grid grid-cols-3 gap-2.5 w-full pt-1"
          >
            <button
              type="button"
              @click="openMediaSheet(true)"
              :class="[
                'p-3 rounded-2xl border-2 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all',
                demoTasks.watched
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-400',
              ]"
            >
              <FontAwesomeIcon :icon="faEye" class="text-2xl" />
              <span class="text-[11px] font-black">Visto</span>
              <span
                v-if="demoTasks.watched"
                class="w-5 h-5 rounded-full bg-emerald-500 text-white text-[10px] flex items-center justify-center"
              >
                <FontAwesomeIcon :icon="faCheck" />
              </span>
            </button>

            <button
              type="button"
              @click="demoTasks.face = !demoTasks.face"
              :class="[
                'p-3 rounded-2xl border-2 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all',
                demoTasks.face
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-400',
              ]"
            >
              <FontAwesomeIcon :icon="faFaceSmile" class="text-2xl" />
              <span class="text-[11px] font-black">Imitado</span>
              <span
                v-if="demoTasks.face"
                class="w-5 h-5 rounded-full bg-emerald-500 text-white text-[10px] flex items-center justify-center"
              >
                <FontAwesomeIcon :icon="faCheck" />
              </span>
            </button>

            <button
              type="button"
              @click="demoTasks.practiced = !demoTasks.practiced"
              :class="[
                'p-3 rounded-2xl border-2 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all',
                demoTasks.practiced
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-400',
              ]"
            >
              <FontAwesomeIcon :icon="faHands" class="text-2xl" />
              <span class="text-[11px] font-black">Practicado</span>
              <span
                v-if="demoTasks.practiced"
                class="w-5 h-5 rounded-full bg-emerald-500 text-white text-[10px] flex items-center justify-center"
              >
                <FontAwesomeIcon :icon="faCheck" />
              </span>
            </button>
          </div>
        </section>

        <!-- Opciones con imagen al lado -->
        <div
          v-if="
            (currentChallenge.challenge_type === 'QUIZ_MULTIPLE' ||
              currentChallenge.challenge_type === 'REVERSE_QUIZ') &&
            shuffledOptions.length > 0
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
              feedbackState === 'incorrect' && failedOption === opt
                ? 'bg-red-500 text-white border-red-600'
                : feedbackState === 'incorrect' &&
                    parsedConfig.correct_answer &&
                    opt.trim().toLowerCase() ===
                      parsedConfig.correct_answer.toLowerCase()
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

      <!-- Pie inferior -->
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

  <!-- BottomSheet: tocar el video reinicia desde el inicio -->
  <BottomSheet v-model="isMediaSheetOpen" :title="mediaSheetTitle">
    <div v-if="mediaSheetSigns.length > 0" class="flex flex-col items-center gap-3">
      <div
        @click="playSheetFromStart"
        class="w-60 sm:w-64 aspect-[9/16] rounded-2xl overflow-hidden bg-slate-950 border-2 border-slate-300 relative cursor-pointer"
        title="Toca para repetir"
      >
        <video
          v-if="activeSheetSign && getVideoUrl(activeSheetSign)"
          ref="sheetVideoEl"
          :key="activeSheetSign.id + '_' + sheetPlayIndex"
          :src="getVideoUrl(activeSheetSign)"
          preload="metadata"
          playsinline
          @ended="onSheetVideoEnded"
          class="w-full h-full object-cover pointer-events-none"
        />
        <div
          v-else
          class="w-full h-full flex items-center justify-center p-4 text-center text-xs font-bold text-slate-400"
        >
          Sin video
        </div>

        <div
          v-if="mediaSheetSigns.length > 1"
          class="absolute bottom-2 inset-x-2 bg-slate-950/85 text-white text-center py-1 px-2 rounded-xl text-xs font-black"
        >
          {{ sheetPlayIndex + 1 }} / {{ mediaSheetSigns.length }}
          <template v-if="isDemoChallenge && activeSheetSign?.gloss">
            • {{ activeSheetSign.gloss }}
          </template>
        </div>
      </div>
    </div>
  </BottomSheet>
</template>