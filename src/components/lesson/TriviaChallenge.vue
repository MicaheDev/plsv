<script setup>
import { ref, computed, onMounted } from "vue";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import {
  faLightbulb,
  faCheck,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { shuffleArray } from "@/utilities/lessonHelpers";

const props = defineProps({
  challenge: { type: Object, required: true },
  parsedConfig: { type: Object, required: true },
  feedbackState: { type: String, default: null },
  isLocked: { type: Boolean, default: false },
});

const emit = defineEmits(["correct", "incorrect", "info", "clear-info"]);

const selectedOption = ref("");
const failedOptions = ref([]);
const shuffledOptions = ref([]);

const correctAnswer = computed(() =>
  String(props.parsedConfig.correct_answer || "").trim(),
);

const isCorrectOption = (opt) =>
  Boolean(correctAnswer.value) &&
  String(opt || "")
    .trim()
    .toLowerCase() === correctAnswer.value.toLowerCase();

onMounted(() => {
  const unique = [];
  const addUnique = (val) => {
    const clean = String(val || "").trim();
    if (!clean) return;
    if (!unique.some((u) => u.toLowerCase() === clean.toLowerCase())) {
      unique.push(clean);
    }
  };

  for (const opt of props.parsedConfig.options) {
    addUnique(opt);
  }
  addUnique(correctAnswer.value);

  shuffledOptions.value = shuffleArray(unique);
});

const selectOption = (opt) => {
  if (props.isLocked) return;
  if (props.feedbackState === "info") {
    emit("clear-info");
  }
  selectedOption.value = opt;
};

const checkAnswer = () => {
  if (!selectedOption.value) {
    emit("info", "Elige una respuesta antes de comprobar");
    return;
  }

  if (isCorrectOption(selectedOption.value)) {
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
};

defineExpose({ checkAnswer, retry });
</script>

<template>
  <section class="space-y-3">
    <div class="flex items-center justify-center">
      <span
        class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-black uppercase tracking-wider text-amber-700"
      >
        <FontAwesomeIcon :icon="faLightbulb" class="text-[11px]" />
        <span>Trivia LSV</span>
      </span>
    </div>

    <div class="space-y-2.5">
      <button
        v-for="(opt, idx) in shuffledOptions"
        :key="idx + '_' + opt"
        type="button"
        :disabled="isLocked"
        @click="selectOption(opt)"
        :class="[
          'w-full px-4 py-3.5 rounded-2xl border-2 text-left text-sm font-black transition-all cursor-pointer flex items-center justify-between gap-3',
          feedbackState === 'incorrect' && failedOptions.includes(opt)
            ? 'bg-red-50 border-red-500 text-red-700'
            : feedbackState === 'incorrect' && isCorrectOption(opt)
              ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
              : feedbackState === 'correct' && selectedOption === opt
                ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                : selectedOption === opt
                  ? 'bg-blue-50 border-blue-600 text-blue-950 shadow-xs'
                  : 'bg-white border-slate-200 text-slate-800 hover:border-blue-400',
        ]"
      >
        <span>{{ opt }}</span>

        <span
          v-if="
            (feedbackState === 'incorrect' && failedOptions.includes(opt)) ||
            (feedbackState === 'incorrect' && isCorrectOption(opt)) ||
            selectedOption === opt
          "
          :class="[
            'w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-white',
            feedbackState === 'incorrect' && failedOptions.includes(opt)
              ? 'bg-red-500'
              : feedbackState === 'correct' ||
                  (feedbackState === 'incorrect' && isCorrectOption(opt))
                ? 'bg-emerald-500'
                : 'bg-blue-600',
          ]"
        >
          <FontAwesomeIcon
            :icon="
              feedbackState === 'incorrect' && failedOptions.includes(opt)
                ? faXmark
                : faCheck
            "
            class="text-[10px]"
          />
        </span>
      </button>
    </div>
  </section>
</template>
