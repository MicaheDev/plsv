<script setup>
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { faLightbulb } from "@fortawesome/free-solid-svg-icons";

defineProps({
  hint: {
    type: String,
    default: "",
  },
});
</script>

<template>
  <div
    v-if="hint"
    class="p-3 rounded-2xl bg-amber-50 border-2 border-amber-300 flex items-start gap-2.5 text-amber-950"
  >
    <FontAwesomeIcon
      :icon="faLightbulb"
      class="text-amber-500 mt-0.5 shrink-0"
    />
    <div class="text-xs">
      <span class="font-black uppercase block text-[10px] text-amber-700"
        >Expresión no manual sugerida</span
      >
      <span class="font-bold">{{ hint }}</span>
    </div>
  </div>
</template>
