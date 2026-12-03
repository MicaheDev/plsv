<script setup>
import { ref, computed, watch, onMounted } from "vue";
import ChallengeVideoPlayer from "@/components/lesson/ChallengeVideoPlayer.vue";
import { shuffleArray } from "@/utilities/lessonHelpers";

const props = defineProps({
  challenge: { type: Object, required: true },
  parsedConfig: { type: Object, required: true },
  targetPhrase: { type: Object, default: null },
  phraseSigns: { type: Array, default: () => [] },
  signsCatalog: { type: Array, default: () => [] },
  feedbackState: { type: String, default: null },
  isLocked: { type: Boolean, default: false },
});

const emit = defineEmits(["correct", "incorrect", "info", "clear-info"]);

const playerRef = ref(null);
const selectedGloss = ref("");
const failedChoices = ref([]);
const shuffledChoices = ref([]);

const glossTokens = computed(() => {
  if (props.parsedConfig.gloss_tokens.length > 0) {
    return props.parsedConfig.gloss_tokens;
  }
  if (props.phraseSigns.length > 0) {
    return props.phraseSigns.map((s) => s.gloss).filter(Boolean);
  }
  return String(props.targetPhrase?.glosses || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
});

const missingIndex = computed(() => {
  if (glossTokens.value.length === 0) return 0;
  const idx = Number(props.parsedConfig.missing_gloss_index || 0);
  return Math.max(0, Math.min(idx, glossTokens.value.length - 1));
});

const correctGloss = computed(() => {
  return (
    glossTokens.value[missingIndex.value] ||
    props.parsedConfig.correct_answer ||
    ""
  ).trim();
});

const isChallengeCompleted = computed(
  () => props.feedbackState === "correct" || props.feedbackState === "incorrect",
);

const videoTagText = computed(() => {
  if (!isChallengeCompleted.value) return "";
  return [glossTokens.value.join(" "), props.targetPhrase?.sentence_meaning]
    .filter(Boolean)
    .join(" — ");
});

const buildChoices = () => {
  const unique = [];
  const addUnique = (val) => {
    const clean = String(val || "").trim();
    if (!clean) return;
    if (!unique.some((u) => u.toLowerCase() === clean.toLowerCase())) {
      unique.push(clean);
    }
  };

  for (const ch of props.parsedConfig.gloss_choices) {
    addUnique(ch);
  }
  addUnique(correctGloss.value);

  if (unique.length < 2) {
    for (const tok of glossTokens.value) {
      addUnique(tok);
    }
  }
  if (unique.length < 2) {
    for (const sign of props.signsCatalog) {
      if (unique.length >= 4) break;
      addUnique(sign.gloss);
    }
  }

  shuffledChoices.value = shuffleArray(unique);
};

onMounted(() => {
  buildChoices();
});

watch(glossTokens, () => {
  if (shuffledChoices.value.length < 2 && glossTokens.value.length > 0) {
    buildChoices();
  }
});

const selectChoice = (choice) => {
  if (props.isLocked) return;
  if (props.feedbackState === "info") {
    emit("clear-info");
  }
  selectedGloss.value = selectedGloss.value === choice ? "" : choice;
};

const clearSlotSelection = () => {
  if (props.isLocked || !selectedGloss.value) return;
  if (props.feedbackState === "info") {
    emit("clear-info");
  }
  selectedGloss.value = "";
};

const checkAnswer = () => {
  if (!selectedGloss.value) {
    emit("info", "Elige una glosa para completar la frase");
    return;
  }

  const expected = correctGloss.value.trim().toLowerCase();
  const chosen = selectedGloss.value.trim().toLowerCase();

  if (expected && chosen === expected) {
    emit("correct");
  } else {
    if (!failedChoices.value.includes(selectedGloss.value)) {
      failedChoices.value.push(selectedGloss.value);
    }
    emit(
      "incorrect",
      correctGloss.value ? `Glosa correcta: ${correctGloss.value}` : "",
    );
  }
};

const retry = () => {
  selectedGloss.value = "";
  playerRef.value?.replay?.();
};

defineExpose({ checkAnswer, retry });
</script>

<template>
  <section class="space-y-4">
    <div class="bg-white rounded-3xl space-y-3">
      <ChallengeVideoPlayer
        ref="playerRef"
        :signs="phraseSigns"
        show-sequence-counter
        :tag-text="videoTagText"
        empty-text="Frase sin video asociado"
      />
    </div>

    <!-- Frase de glosas con hueco interactivo -->
    <div
      class="p-3.5 rounded-2xl bg-slate-50 border-2 border-slate-200 flex flex-wrap items-center justify-center gap-2"
    >
      <template v-for="(token, idx) in glossTokens" :key="idx + '_' + token">
        <button
          v-if="idx === missingIndex"
          type="button"
          :disabled="isLocked || !selectedGloss"
          @click="clearSlotSelection"
          :class="[
            'min-w-[88px] px-3.5 py-2 rounded-xl border-2 text-xs font-black uppercase text-center transition-all',
            feedbackState === 'correct'
              ? 'bg-emerald-500 border-emerald-600 text-white'
              : feedbackState === 'incorrect'
                ? 'bg-red-500 border-red-600 text-white'
                : selectedGloss
                  ? 'bg-blue-500 border-blue-600 text-white cursor-pointer'
                  : 'border-dashed border-blue-400 bg-blue-50/70 text-blue-400',
          ]"
        >
          {{ selectedGloss || "______" }}
        </button>

        <span
          v-else
          class="px-3.5 py-2 rounded-xl bg-white border-2 border-slate-200 text-xs font-black uppercase text-slate-800"
        >
          {{ token }}
        </span>
      </template>
    </div>

    <!-- Opciones de glosas -->
    <div class="grid grid-cols-2 gap-2.5">
      <button
        v-for="(choice, idx) in shuffledChoices"
        :key="idx + '_' + choice"
        type="button"
        :disabled="isLocked"
        @click="selectChoice(choice)"
        :class="[
          'w-full px-4 py-3 rounded-2xl border-2 text-xs sm:text-sm font-black uppercase text-center transition-all cursor-pointer',
          feedbackState === 'incorrect' && failedChoices.includes(choice)
            ? 'bg-red-50 border-red-500 text-red-700'
            : feedbackState === 'incorrect' &&
                correctGloss &&
                choice.trim().toLowerCase() === correctGloss.toLowerCase()
              ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
              : feedbackState === 'correct' && selectedGloss === choice
                ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                : selectedGloss === choice
                  ? 'bg-blue-500 border-blue-600 text-white shadow-xs'
                  : 'bg-white border-slate-200 text-slate-800 hover:border-blue-400',
        ]"
      >
        {{ choice }}
      </button>
    </div>
  </section>
</template>
