<script setup>
import { ref, computed, onMounted } from "vue";
import ChallengeVideoPlayer from "@/components/lesson/ChallengeVideoPlayer.vue";
import {
  shuffleArray,
  getSignVideoUrl,
  getSignRepresentationUrl,
} from "@/utilities/lessonHelpers";

const props = defineProps({
  challenge: { type: Object, required: true },
  parsedConfig: { type: Object, required: true },
  targetSign: { type: Object, default: null },
  targetPhrase: { type: Object, default: null },
  phraseSigns: { type: Array, default: () => [] },
  signsCatalog: { type: Array, default: () => [] },
  feedbackState: { type: String, default: null },
  isLocked: { type: Boolean, default: false },
});

const emit = defineEmits(["correct", "incorrect", "info", "clear-info"]);

const playerRef = ref(null);
const selectedOption = ref("");
const failedOptions = ref([]);
const shuffledOptions = ref([]);

const getSignById = (id) =>
  props.signsCatalog.find((s) => s.id === id) || null;

const getOptionImageUrl = (optionText) => {
  const label = String(optionText || "")
    .trim()
    .toLowerCase();
  if (!label) return "";
  const match = props.signsCatalog.find(
    (s) =>
      s.meaning?.trim().toLowerCase() === label ||
      s.gloss?.trim().toLowerCase() === label,
  );
  return match ? getSignRepresentationUrl(match) : "";
};

const correctAnswer = computed(() => {
  if (props.parsedConfig.correct_answer) {
    return props.parsedConfig.correct_answer;
  }
  if (props.targetSign) {
    return props.targetSign.meaning || props.targetSign.gloss || "";
  }
  if (props.targetPhrase) {
    return (
      props.targetPhrase.sentence_meaning || props.targetPhrase.glosses || ""
    );
  }
  return "";
});

const isChallengeCompleted = computed(
  () => props.feedbackState === "correct" || props.feedbackState === "incorrect",
);

const videoTagText = computed(() => {
  if (!isChallengeCompleted.value) return "";
  if (props.targetSign) {
    return [props.targetSign.gloss, props.targetSign.meaning]
      .filter(Boolean)
      .join(" — ");
  }
  if (props.targetPhrase) {
    return [
      props.targetPhrase.glosses,
      props.targetPhrase.sentence_meaning,
    ]
      .filter(Boolean)
      .join(" — ");
  }
  return "";
});

const buildOptions = () => {
  const { options, quiz_sign_options } = props.parsedConfig;
  const correctText = correctAnswer.value.trim();

  const uniqueOptions = [];
  const addUnique = (val, imageUrl = "") => {
    const clean = String(val || "").trim();
    if (!clean) return;
    if (
      !uniqueOptions.some(
        (existing) => existing.label.toLowerCase() === clean.toLowerCase(),
      )
    ) {
      uniqueOptions.push({
        label: clean,
        imageUrl: imageUrl || getOptionImageUrl(clean),
      });
    }
  };

  for (const qOpt of quiz_sign_options) {
    const sign = getSignById(qOpt.sign_id);
    if (sign) {
      addUnique(
        sign.meaning || sign.gloss || "",
        getSignRepresentationUrl(sign),
      );
    }
  }

  for (const opt of options) {
    addUnique(opt);
  }

  addUnique(
    correctText,
    props.targetSign ? getSignRepresentationUrl(props.targetSign) : "",
  );

  // Si hay menos de 2 opciones configuradas, rellena con señas del catálogo
  if (uniqueOptions.length < 2) {
    for (const s of props.signsCatalog) {
      if (uniqueOptions.length >= 4) break;
      addUnique(s.meaning || s.gloss || "", getSignRepresentationUrl(s));
    }
  }

  shuffledOptions.value = shuffleArray(uniqueOptions).slice(0, 4);
};

onMounted(() => {
  buildOptions();
});

const selectOption = (label) => {
  if (props.isLocked) return;
  if (props.feedbackState === "info") {
    emit("clear-info");
  }
  selectedOption.value = label;
};

const checkAnswer = () => {
  if (!selectedOption.value) {
    emit("info", "Elige una opción antes de comprobar");
    return;
  }

  const expected = correctAnswer.value.trim().toLowerCase();
  const chosen = selectedOption.value.trim().toLowerCase();

  if (expected && chosen === expected) {
    emit("correct");
  } else {
    if (!failedOptions.value.includes(selectedOption.value)) {
      failedOptions.value.push(selectedOption.value);
    }
    emit(
      "incorrect",
      correctAnswer.value ? `Respuesta correcta: ${correctAnswer.value}` : "",
    );
  }
};

const retry = () => {
  selectedOption.value = "";
  playerRef.value?.replay?.();
};

defineExpose({ checkAnswer, retry });
</script>

<template>
  <section
    v-if="challenge.target_type === 'SIGN' && targetSign"
    class="bg-white rounded-3xl space-y-3"
  >
    <ChallengeVideoPlayer
      ref="playerRef"
      :video-url="getSignVideoUrl(targetSign)"
      :image-url="getSignRepresentationUrl(targetSign)"
      :image-alt="targetSign.meaning || 'Seña'"
      :tag-text="videoTagText"
    />
  </section>

  <section
    v-else-if="challenge.target_type === 'PHRASE'"
    class="bg-white rounded-3xl border-2 border-slate-200 p-3 space-y-3"
  >
    <ChallengeVideoPlayer
      ref="playerRef"
      :signs="phraseSigns"
      :tag-text="videoTagText"
      :empty-text="
        targetPhrase?.glosses ||
        phraseSigns.map((s) => s.gloss).join(' ') ||
        'Sin video'
      "
    />
  </section>

  <div v-if="shuffledOptions.length > 0" class="grid grid-cols-2 gap-2.5">
    <button
      v-for="(opt, idx) in shuffledOptions"
      :key="idx + '_' + opt.label"
      type="button"
      :disabled="isLocked"
      @click="selectOption(opt.label)"
      :class="[
        'w-full rounded-2xl aspect-[4/3] relative border-2 text-sm font-black transition-all cursor-pointer',
        !opt.imageUrl ? 'min-h-24' : '',
        feedbackState === 'incorrect' && failedOptions.includes(opt.label)
          ? 'bg-red-500 text-white border-red-600'
          : feedbackState === 'incorrect' &&
              correctAnswer &&
              opt.label.trim().toLowerCase() ===
                correctAnswer.trim().toLowerCase()
            ? 'bg-emerald-500 text-white border-emerald-600'
            : selectedOption === opt.label
              ? 'bg-blue-500  border-blue-600 shadow-xs'
              : 'bg-white text-slate-800 border-slate-200 hover:border-blue-400',
      ]"
    >
      <img
        v-if="opt.imageUrl"
        :src="opt.imageUrl"
        :alt="opt.label"
        class="w-full h-full rounded-xl object-cover bg-slate-100 shrink-0 border border-black/10"
      />
      <span
        class="truncate absolute bottom-2 inset-x-0 bg-white w-min mx-auto px-4 py-1 rounded-lg"
        >{{ opt.label }}</span
      >
    </button>
  </div>
</template>
