<script setup>
import { ref, computed, watch, onMounted } from "vue";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { faRotateLeft } from "@fortawesome/free-solid-svg-icons";
import ChallengeVideoPlayer from "@/components/lesson/ChallengeVideoPlayer.vue";
import { shuffleArray } from "@/utilities/lessonHelpers";

const props = defineProps({
  challenge: { type: Object, required: true },
  parsedConfig: { type: Object, required: true },
  targetPhrase: { type: Object, default: null },
  phraseSigns: { type: Array, default: () => [] },
  feedbackState: { type: String, default: null },
  isLocked: { type: Boolean, default: false },
});

const emit = defineEmits(["correct", "incorrect", "info", "clear-info"]);

const playerRef = ref(null);
const bankItems = ref([]);
const selectedIds = ref([]);

const expectedTokens = computed(() => {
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

const selectedItems = computed(() =>
  selectedIds.value
    .map((id) => bankItems.value.find((item) => item.id === id))
    .filter(Boolean),
);

const isChallengeCompleted = computed(
  () => props.feedbackState === "correct" || props.feedbackState === "incorrect",
);

const videoTagText = computed(() => {
  if (!isChallengeCompleted.value) return "";
  return [expectedTokens.value.join(" "), props.targetPhrase?.sentence_meaning]
    .filter(Boolean)
    .join(" — ");
});

const buildBank = () => {
  const items = expectedTokens.value.map((text, idx) => ({
    id: `tok_${idx}`,
    text,
  }));

  let shuffled = shuffleArray(items);
  const expectedText = expectedTokens.value.join(" ").toLowerCase();
  const hasDistinctTokens =
    new Set(expectedTokens.value.map((t) => t.toLowerCase())).size > 1;

  if (hasDistinctTokens && items.length > 1) {
    for (let attempt = 0; attempt < 5; attempt++) {
      if (shuffled.map((i) => i.text).join(" ").toLowerCase() !== expectedText) {
        break;
      }
      shuffled = shuffleArray(items);
    }
  }

  bankItems.value = shuffled;
};

onMounted(() => {
  buildBank();
});

watch(expectedTokens, () => {
  if (bankItems.value.length === 0 && expectedTokens.value.length > 0) {
    buildBank();
  }
});

const addToken = (itemId) => {
  if (props.isLocked || selectedIds.value.includes(itemId)) return;
  if (props.feedbackState === "info") {
    emit("clear-info");
  }
  selectedIds.value.push(itemId);
};

const removeToken = (itemId) => {
  if (props.isLocked) return;
  if (props.feedbackState === "info") {
    emit("clear-info");
  }
  selectedIds.value = selectedIds.value.filter((id) => id !== itemId);
};

const clearAll = () => {
  if (props.isLocked) return;
  if (props.feedbackState === "info") {
    emit("clear-info");
  }
  selectedIds.value = [];
};

const checkAnswer = () => {
  if (selectedIds.value.length < expectedTokens.value.length) {
    emit(
      "info",
      selectedIds.value.length === 0
        ? "Ordena las glosas antes de comprobar"
        : "Te faltan glosas por colocar",
    );
    return;
  }

  const chosenOrder = selectedItems.value
    .map((i) => i.text.trim().toUpperCase())
    .join(" ");
  const expectedOrder = expectedTokens.value
    .map((t) => t.trim().toUpperCase())
    .join(" ");

  if (expectedOrder && chosenOrder === expectedOrder) {
    emit("correct");
  } else {
    emit(
      "incorrect",
      expectedTokens.value.length > 0
        ? `Orden correcto: ${expectedTokens.value.join(" ")}`
        : "",
    );
  }
};

const retry = () => {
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

    <!-- Bandeja de orden construido -->
    <div class="space-y-1.5">
      <div class="flex items-center justify-between px-1">
        <span class="text-[11px] font-black uppercase text-slate-500">
          Tu orden ({{ selectedItems.length }} / {{ expectedTokens.length }})
        </span>
        <button
          v-if="selectedItems.length > 0 && !isLocked"
          type="button"
          @click="clearAll"
          class="text-[11px] font-black text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
        >
          <FontAwesomeIcon :icon="faRotateLeft" class="text-[10px]" />
          <span>Limpiar</span>
        </button>
      </div>

      <div
        :class="[
          'min-h-[68px] p-3 rounded-2xl border-2 flex flex-wrap items-center gap-2 transition-colors',
          feedbackState === 'correct'
            ? 'bg-emerald-50 border-emerald-400'
            : feedbackState === 'incorrect'
              ? 'bg-red-50 border-red-400'
              : 'bg-slate-50 border-slate-200',
        ]"
      >
        <span
          v-if="selectedItems.length === 0"
          class="text-xs font-bold text-slate-400 mx-auto text-center"
        >
          Toca las glosas de abajo en el orden correcto
        </span>

        <button
          v-for="item in selectedItems"
          :key="'sel_' + item.id"
          type="button"
          :disabled="isLocked"
          @click="removeToken(item.id)"
          :class="[
            'px-3.5 py-2 rounded-xl border-2 text-xs font-black uppercase transition-all cursor-pointer',
            feedbackState === 'correct'
              ? 'bg-emerald-500 border-emerald-600 text-white'
              : feedbackState === 'incorrect'
                ? 'bg-red-500 border-red-600 text-white'
                : 'bg-blue-500 border-blue-600 text-white',
          ]"
        >
          {{ item.text }}
        </button>
      </div>
    </div>

    <!-- Banco de glosas disponibles -->
    <div class="flex flex-wrap justify-center gap-2 pt-1">
      <button
        v-for="item in bankItems"
        :key="'bank_' + item.id"
        type="button"
        :disabled="isLocked || selectedIds.includes(item.id)"
        @click="addToken(item.id)"
        :class="[
          'px-3.5 py-2 rounded-xl border-2 text-xs font-black uppercase transition-all',
          selectedIds.includes(item.id)
            ? 'border-dashed border-slate-200 bg-slate-100 text-transparent select-none'
            : 'bg-white border-slate-200 text-slate-800 hover:border-blue-400 cursor-pointer',
        ]"
      >
        {{ item.text }}
      </button>
    </div>
  </section>
</template>
