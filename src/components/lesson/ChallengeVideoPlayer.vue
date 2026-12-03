<script setup>
import { ref, computed, watch, nextTick } from "vue";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { faHands } from "@fortawesome/free-solid-svg-icons";
import { getSignVideoUrl } from "@/utilities/lessonHelpers";

const FIXED_PLAYBACK_RATE = 1.25;

const props = defineProps({
  videoUrl: {
    type: String,
    default: "",
  },
  signs: {
    type: Array,
    default: () => [],
  },
  imageUrl: {
    type: String,
    default: "",
  },
  imageAlt: {
    type: String,
    default: "Seña",
  },
  emptyText: {
    type: String,
    default: "",
  },
  showSequenceCounter: {
    type: Boolean,
    default: false,
  },
  tagText: {
    type: String,
    default: "",
  },
});

const videoEl = ref(null);
const playIndex = ref(0);

const videoSequence = computed(() => {
  if (Array.isArray(props.signs) && props.signs.length > 0) {
    return props.signs.map((s) => getSignVideoUrl(s)).filter(Boolean);
  }
  return props.videoUrl ? [props.videoUrl] : [];
});

const currentVideoSrc = computed(
  () => videoSequence.value[playIndex.value] || videoSequence.value[0] || "",
);

const shouldLoopSingle = computed(() => videoSequence.value.length <= 1);

const applyPlaybackRate = () => {
  if (!videoEl.value) return;
  videoEl.value.defaultPlaybackRate = FIXED_PLAYBACK_RATE;
  videoEl.value.playbackRate = FIXED_PLAYBACK_RATE;
};

const replay = async () => {
  await nextTick();
  if (!videoEl.value) return;
  videoEl.value.playsInline = true;
  applyPlaybackRate();
  try {
    videoEl.value.currentTime = 0;
    await videoEl.value.play();
    applyPlaybackRate();
  } catch {
    // Evita errores si el navegador bloquea autoplay
  }
};

const handleEnded = async () => {
  if (videoSequence.value.length <= 1) return;
  playIndex.value = (playIndex.value + 1) % videoSequence.value.length;
  await replay();
};

watch(
  () => [props.videoUrl, props.signs],
  async () => {
    playIndex.value = 0;
    await replay();
  },
  { immediate: true, deep: true },
);

defineExpose({ replay });
</script>

<template>
  <div
    class="w-full aspect-[3/2] rounded-2xl bg-slate-950 border-2 border-slate-200 overflow-hidden flex items-center justify-center relative"
  >
    <video
      v-if="currentVideoSrc"
      ref="videoEl"
      :key="currentVideoSrc + '_' + playIndex"
      :src="currentVideoSrc"
      autoplay
      :loop="shouldLoopSingle"
      playsinline
      @loadedmetadata="applyPlaybackRate"
      @play="applyPlaybackRate"
      @ended="handleEnded"
      class="w-full h-full object-cover object-top"
    />
    <img
      v-else-if="imageUrl"
      :src="imageUrl"
      :alt="imageAlt"
      class="w-full h-full object-cover"
    />
    <div
      v-else-if="emptyText"
      class="w-full h-full flex flex-col items-center justify-center gap-2 text-xs font-bold text-slate-400 p-4 text-center"
    >
      <FontAwesomeIcon :icon="faHands" class="text-3xl text-slate-500" />
      <span>{{ emptyText }}</span>
    </div>
    <FontAwesomeIcon
      v-else
      :icon="faHands"
      class="text-4xl text-blue-600/50"
    />

    <span
      v-if="showSequenceCounter && videoSequence.length > 1"
      class="absolute top-2 right-2 px-2.5 py-0.5 rounded-lg bg-slate-950/75 text-white text-[10px] font-black"
    >
      {{ playIndex + 1 }} / {{ videoSequence.length }}
    </span>

    <span
      v-if="tagText"
      class="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] px-2.5 py-1 rounded-xl bg-slate-950/80 text-white text-xs font-black truncate"
    >
      {{ tagText }}
    </span>
  </div>
</template>