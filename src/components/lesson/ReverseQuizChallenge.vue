<script setup>
import { ref, computed, watch, onMounted, nextTick } from "vue";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { faCheck } from "@fortawesome/free-solid-svg-icons";
import {
  shuffleArray,
  getSignVideoUrl,
  resolvePhraseSigns,
} from "@/utilities/lessonHelpers";

const props = defineProps({
  challenge: { type: Object, required: true },
  parsedConfig: { type: Object, required: true },
  targetSign: { type: Object, default: null },
  signsCatalog: { type: Array, default: () => [] },
  phrasesCatalog: { type: Array, default: () => [] },
  reverseSlotSigns: {
    type: Object,
    default: () => ({ correct: [], wrong: [] }),
  },
  feedbackState: { type: String, default: null },
  isLocked: { type: Boolean, default: false },
});

const emit = defineEmits(["correct", "incorrect", "info", "clear-info"]);

const selectedOption = ref("");
const failedOptions = ref([]);
const reverseOptions = ref([]);
const optionPlayIndexes = ref({});
const reverseVideoEls = ref([]);

const getSignById = (id) =>
  props.signsCatalog.find((s) => s.id === id) || null;
const getPhraseById = (id) =>
  props.phrasesCatalog.find((p) => p.id === id) || null;

const resolveSlotVideoUrls = (slot, orchestrated = []) => {
  if (!slot) return [];
  if (slot.target_type === "PHRASE") {
    const phrase = getPhraseById(slot.phrase_id);
    const seq = resolvePhraseSigns(orchestrated, phrase, props.signsCatalog);
    return seq.map((s) => getSignVideoUrl(s)).filter(Boolean);
  }
  const url = getSignVideoUrl(getSignById(slot.sign_id));
  return url ? [url] : [];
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

const resolveSlotTag = (slot) => {
  if (!slot) return "";
  if (slot.target_type === "PHRASE") {
    const phrase = getPhraseById(slot.phrase_id);
    return [phrase?.glosses, phrase?.sentence_meaning]
      .filter(Boolean)
      .join(" — ");
  }
  const sign = getSignById(slot.sign_id);
  return [sign?.gloss, sign?.meaning].filter(Boolean).join(" — ");
};

const isChallengeCompleted = computed(
  () => props.feedbackState === "correct" || props.feedbackState === "incorrect",
);

const getActiveVideoUrl = (opt) => {
  if (!opt?.videoUrls?.length) return "";
  const idx = optionPlayIndexes.value[opt.id] || 0;
  return opt.videoUrls[idx] || opt.videoUrls[0] || "";
};

const onOptionVideoEnded = async (opt, domIdx) => {
  if (!opt?.videoUrls || opt.videoUrls.length <= 1) return;
  const current = optionPlayIndexes.value[opt.id] || 0;
  optionPlayIndexes.value[opt.id] = (current + 1) % opt.videoUrls.length;
  await nextTick();
  const vid = reverseVideoEls.value[domIdx];
  if (vid) {
    vid.currentTime = 0;
    vid.play?.().catch(() => {});
  }
};

const startVideosLoop = async () => {
  await nextTick();
  for (const vid of reverseVideoEls.value.filter(Boolean)) {
    vid.playsInline = true;
    try {
      vid.currentTime = 0;
      await vid.play();
    } catch {
      // Evita errores si el navegador bloquea autoplay
    }
  }
};

onMounted(async () => {
  const { reverse_correct, reverse_wrong } = props.parsedConfig;
  const items = [];

  if (reverse_correct) {
    items.push({
      id: "opt_correct",
      label: resolveSlotLabel(reverse_correct, "Opción A"),
      tagText: resolveSlotTag(reverse_correct),
      videoUrls: resolveSlotVideoUrls(
        reverse_correct,
        props.reverseSlotSigns?.correct || [],
      ),
      isCorrect: true,
    });
  }
  if (reverse_wrong) {
    items.push({
      id: "opt_wrong",
      label: resolveSlotLabel(reverse_wrong, "Opción B"),
      tagText: resolveSlotTag(reverse_wrong),
      videoUrls: resolveSlotVideoUrls(
        reverse_wrong,
        props.reverseSlotSigns?.wrong || [],
      ),
      isCorrect: false,
    });
  }
  if (items.length === 0 && props.targetSign) {
    const distractor = props.signsCatalog.find(
      (s) => s.id !== props.targetSign.id && s.video,
    );
    const targetUrl = getSignVideoUrl(props.targetSign);
    items.push({
      id: "opt_correct",
      label: props.targetSign.meaning || props.targetSign.gloss,
      tagText: [props.targetSign.gloss, props.targetSign.meaning]
        .filter(Boolean)
        .join(" — "),
      videoUrls: targetUrl ? [targetUrl] : [],
      isCorrect: true,
    });
    if (distractor) {
      const distUrl = getSignVideoUrl(distractor);
      items.push({
        id: "opt_wrong",
        label: distractor.meaning || distractor.gloss,
        tagText: [distractor.gloss, distractor.meaning]
          .filter(Boolean)
          .join(" — "),
        videoUrls: distUrl ? [distUrl] : [],
        isCorrect: false,
      });
    }
  }

  reverseOptions.value = shuffleArray(items);
  await startVideosLoop();
});

watch(
  () => props.reverseSlotSigns,
  async (newSlots) => {
    const { reverse_correct, reverse_wrong } = props.parsedConfig;
    reverseOptions.value = reverseOptions.value.map((opt) => {
      if (opt.id === "opt_correct" && reverse_correct) {
        return {
          ...opt,
          videoUrls: resolveSlotVideoUrls(
            reverse_correct,
            newSlots?.correct || [],
          ),
        };
      }
      if (opt.id === "opt_wrong" && reverse_wrong) {
        return {
          ...opt,
          videoUrls: resolveSlotVideoUrls(
            reverse_wrong,
            newSlots?.wrong || [],
          ),
        };
      }
      return opt;
    });
    await startVideosLoop();
  },
  { deep: true },
);

const selectOption = (optId) => {
  if (props.isLocked) return;
  if (props.feedbackState === "info") {
    emit("clear-info");
  }
  selectedOption.value = optId;
};

const checkAnswer = () => {
  if (!selectedOption.value) {
    emit("info", "Selecciona uno de los videos antes de comprobar");
    return;
  }

  const chosen = reverseOptions.value.find(
    (o) => o.id === selectedOption.value,
  );
  if (chosen?.isCorrect) {
    emit("correct");
  } else {
    if (!failedOptions.value.includes(selectedOption.value)) {
      failedOptions.value.push(selectedOption.value);
    }
    const correctOpt = reverseOptions.value.find((o) => o.isCorrect);
    emit(
      "incorrect",
      correctOpt?.label ? `Respuesta correcta: ${correctOpt.label}` : "",
    );
  }
};

const retry = async () => {
  selectedOption.value = "";
  await startVideosLoop();
};

defineExpose({ checkAnswer, retry });
</script>

<template>
  <section class="flex flex-col gap-3">
    <button
      v-for="(opt, idx) in reverseOptions"
      :key="opt.id"
      type="button"
      :disabled="isLocked"
      @click="selectOption(opt.id)"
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
          v-if="getActiveVideoUrl(opt)"
          :ref="(el) => (reverseVideoEls[idx] = el)"
          :key="getActiveVideoUrl(opt) + '_' + (optionPlayIndexes[opt.id] || 0)"
          :src="getActiveVideoUrl(opt)"
          autoplay
          :loop="opt.videoUrls.length <= 1"
          playsinline
          @ended="onOptionVideoEnded(opt, idx)"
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

        <span
          v-if="isChallengeCompleted && opt.tagText"
          class="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] px-2.5 py-1 rounded-xl bg-slate-950/80 text-white text-xs font-black truncate"
        >
          {{ opt.tagText }}
        </span>
      </div>
    </button>
  </section>
</template>
