<script setup>
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { faBookOpen } from "@fortawesome/free-solid-svg-icons";
import ChallengeVideoPlayer from "@/components/lesson/ChallengeVideoPlayer.vue";
import NonManualHintBanner from "@/components/lesson/NonManualHintBanner.vue";
import {
  getSignVideoUrl,
  getSignRepresentationUrl,
} from "@/utilities/lessonHelpers";

const props = defineProps({
  challenge: { type: Object, required: true },
  targetSign: { type: Object, default: null },
  targetPhrase: { type: Object, default: null },
  phraseSigns: { type: Array, default: () => [] },
  nonManualHint: { type: String, default: "" },
});

const emit = defineEmits(["advance"]);

const checkAnswer = () => {
  emit("advance");
};

defineExpose({ checkAnswer });
</script>

<template>
  <section class="space-y-3">
    <div class="flex items-center justify-center">
      <span
        class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-black uppercase tracking-wider text-blue-700"
      >
        <FontAwesomeIcon :icon="faBookOpen" class="text-[11px]" />
        <span>{{
          challenge.challenge_type === "FREE_PRACTICE"
            ? "Práctica Libre"
            : "Aclaración o Curiosidad"
        }}</span>
      </span>
    </div>

    <div
      v-if="challenge.target_type === 'SIGN' && targetSign"
      class="bg-white rounded-3xl space-y-2.5"
    >
      <ChallengeVideoPlayer
        :video-url="getSignVideoUrl(targetSign)"
        :image-url="getSignRepresentationUrl(targetSign)"
        :image-alt="targetSign.meaning || 'Seña'"
      />

      <div
        v-if="targetSign.gloss || targetSign.meaning"
        class="flex flex-wrap items-center justify-center gap-2"
      >
        <span
          v-if="targetSign.gloss"
          class="px-3 py-1 rounded-xl bg-slate-100 border border-slate-200 text-xs font-black uppercase text-slate-800"
        >
          {{ targetSign.gloss }}
        </span>
        <span
          v-if="targetSign.meaning"
          class="text-xs font-bold text-slate-600"
        >
          {{ targetSign.meaning }}
        </span>
      </div>
    </div>

    <div
      v-else-if="challenge.target_type === 'PHRASE'"
      class="bg-white rounded-3xl border-2 border-slate-200 p-3 space-y-2.5"
    >
      <ChallengeVideoPlayer
        :signs="phraseSigns"
        show-sequence-counter
        :empty-text="
          targetPhrase?.glosses ||
          phraseSigns.map((s) => s.gloss).join(' ') ||
          'Sin video'
        "
      />

      <div
        v-if="targetPhrase?.sentence_meaning || targetPhrase?.glosses"
        class="text-center space-y-1 px-1"
      >
        <p
          v-if="targetPhrase?.sentence_meaning"
          class="text-sm font-black text-blue-950"
        >
          {{ targetPhrase.sentence_meaning }}
        </p>
        <p
          v-if="targetPhrase?.glosses"
          class="text-[11px] font-black uppercase text-slate-500 tracking-wide"
        >
          {{ targetPhrase.glosses }}
        </p>
      </div>
    </div>

    <div
      v-if="challenge.sentence"
      class="p-4 rounded-2xl bg-blue-50/70 border-2 border-blue-200 text-sm font-bold text-blue-950 leading-relaxed whitespace-pre-line"
    >
      {{ challenge.sentence }}
    </div>

    <NonManualHintBanner :hint="nonManualHint" />
  </section>
</template>
