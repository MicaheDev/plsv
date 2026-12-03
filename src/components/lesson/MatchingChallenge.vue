<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { faPlay } from "@fortawesome/free-solid-svg-icons";
import ChallengeVideoPlayer from "@/components/lesson/ChallengeVideoPlayer.vue";
import { shuffleArray, getSignVideoUrl } from "@/utilities/lessonHelpers";

const props = defineProps({
  challenge: { type: Object, required: true },
  parsedConfig: { type: Object, required: true },
  targetSign: { type: Object, default: null },
  signsCatalog: { type: Array, default: () => [] },
  feedbackState: { type: String, default: null },
  isLocked: { type: Boolean, default: false },
});

const emit = defineEmits(["correct", "incorrect", "info", "clear-info"]);

const playerRef = ref(null);
const selectedLeftKey = ref("");
const matchedKeys = ref([]);
const activeMatchingKey = ref("");
const shuffledRightMeanings = ref([]);
const wrongLeftKey = ref("");
const wrongRightKey = ref("");
let wrongFlashTimer = null;

const isChallengeCompleted = computed(() => props.feedbackState === "correct");

const videoTagText = computed(() => {
  if (!isChallengeCompleted.value || !activeMatchingItem.value) return "";
  return [activeMatchingItem.value.label, activeMatchingItem.value.meaning]
    .filter(Boolean)
    .join(" — ");
});

const getSignById = (id) =>
  props.signsCatalog.find((s) => s.id === id) || null;

const matchingItems = computed(() => {
  if (props.parsedConfig.matching_pairs.length > 0) {
    return props.parsedConfig.matching_pairs
      .map((p, idx) => {
        const sign = getSignById(p.sign_id);
        if (!sign) return null;
        return {
          key: `match_${idx}_${sign.id}`,
          label: sign.gloss || `Seña ${idx + 1}`,
          meaning: sign.meaning || sign.gloss,
          videoUrl: getSignVideoUrl(sign),
        };
      })
      .filter(Boolean);
  }

  if (props.parsedConfig.pairs.length > 0) {
    return props.parsedConfig.pairs.map((p, idx) => {
      const matchedSign = props.signsCatalog.find(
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
        videoUrl: getSignVideoUrl(matchedSign),
      };
    });
  }

  const fallbackPool = [
    props.targetSign,
    ...props.signsCatalog.filter(
      (s) => s.id !== props.targetSign?.id && s.video && s.meaning,
    ),
  ]
    .filter(Boolean)
    .slice(0, 3);

  return fallbackPool.map((sign, idx) => ({
    key: `match_${idx}_${sign.id}`,
    label: sign.gloss || `Seña ${idx + 1}`,
    meaning: sign.meaning || sign.gloss,
    videoUrl: getSignVideoUrl(sign),
  }));
});

const activeMatchingItem = computed(
  () =>
    matchingItems.value.find((item) => item.key === activeMatchingKey.value) ||
    matchingItems.value[0] ||
    null,
);

onMounted(() => {
  const pairs = matchingItems.value;
  shuffledRightMeanings.value = shuffleArray(
    pairs.map((item) => ({
      key: item.key,
      meaning: item.meaning,
    })),
  );
  activeMatchingKey.value = pairs[0]?.key || "";
});

onBeforeUnmount(() => {
  if (wrongFlashTimer) clearTimeout(wrongFlashTimer);
});

const triggerWrongFlash = (leftKey, rightKey) => {
  if (wrongFlashTimer) clearTimeout(wrongFlashTimer);
  wrongLeftKey.value = leftKey;
  wrongRightKey.value = rightKey;
  wrongFlashTimer = setTimeout(() => {
    wrongLeftKey.value = "";
    wrongRightKey.value = "";
  }, 750);
};

// Cambia el único reproductor de video de MATCHING al seleccionar una seña
const handleSelectMatchingSign = (item) => {
  if (props.isLocked || matchedKeys.value.includes(item.key)) return;
  if (props.feedbackState === "info" || props.feedbackState === "incorrect") {
    emit("clear-info");
  }
  wrongLeftKey.value = "";
  wrongRightKey.value = "";
  selectedLeftKey.value = item.key;
  activeMatchingKey.value = item.key;
  playerRef.value?.replay?.();
};

const handleMatchMeaningSelect = (rightKey) => {
  if (props.isLocked || matchedKeys.value.includes(rightKey)) return;

  if (!selectedLeftKey.value) {
    emit("info", "Primero selecciona una seña");
    return;
  }

  if (selectedLeftKey.value === rightKey) {
    matchedKeys.value.push(rightKey);
    selectedLeftKey.value = "";
    wrongLeftKey.value = "";
    wrongRightKey.value = "";
    emit("clear-info");
    if (matchedKeys.value.length === matchingItems.value.length) {
      emit("correct");
    }
  } else {
    const chosenLeft = selectedLeftKey.value;
    selectedLeftKey.value = "";
    triggerWrongFlash(chosenLeft, rightKey);
    emit("incorrect", "");
  }
};

const checkAnswer = () => {
  if (
    matchingItems.value.length > 0 &&
    matchedKeys.value.length === matchingItems.value.length
  ) {
    emit("correct");
  } else {
    emit("info", "Empareja todas las señas con su significado");
  }
};

const retry = () => {
  playerRef.value?.replay?.();
};

defineExpose({ checkAnswer, retry });
</script>

<template>
  <section class="space-y-3">
    <ChallengeVideoPlayer
      ref="playerRef"
      :video-url="activeMatchingItem?.videoUrl || ''"
      :tag-text="videoTagText"
      empty-text="Selecciona una seña para reproducir el video"
    />

    <div class="flex gap-2.5">
      <!-- Izquierda: botones de señas -->
      <div class="w-1/3 space-y-2">
        <button
          v-for="item in matchingItems"
          :key="'left_' + item.key"
          type="button"
          :disabled="matchedKeys.includes(item.key) || isLocked"
          @click="handleSelectMatchingSign(item)"
          :class="[
            'w-full px-4 h-[50px] rounded-2xl border-2 text-xs font-black flex items-center justify-center cursor-pointer transition-all',
            matchedKeys.includes(item.key)
              ? 'bg-emerald-100 border-emerald-400 text-emerald-800'
              : wrongLeftKey === item.key
                ? 'bg-red-100 border-red-500 text-red-700'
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
          :disabled="matchedKeys.includes(m.key) || isLocked"
          @click="handleMatchMeaningSelect(m.key)"
          :class="[
            'w-full px-4 h-[50px] rounded-2xl border-2 font-black text-center cursor-pointer transition-all',
            matchedKeys.includes(m.key)
              ? 'bg-emerald-100 border-emerald-400 text-emerald-800'
              : wrongRightKey === m.key
                ? 'bg-red-100 border-red-500 text-red-700'
                : 'bg-white border-slate-200 text-slate-800 hover:border-blue-400',
          ]"
        >
          {{ m.meaning }}
        </button>
      </div>
    </div>
  </section>
</template>
