<script setup>
import clsx from "clsx";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import {
  faCheckCircle,
  faCircleXmark,
  faTriangleExclamation,
  faCircleInfo,
  faCheck,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { useToast } from "@/stores/toast";

const { toasts, removeToast } = useToast();

const variantConfig = {
  success: {
    container: "bg-emerald-50 border-emerald-300 text-emerald-950",
    badge: "bg-emerald-500 text-white",
    close: "text-emerald-700 hover:bg-emerald-100",
    icon: faCheckCircle,
  },
  error: {
    container: "bg-red-50 border-red-300 text-red-950",
    badge: "bg-red-500 text-white",
    close: "text-red-700 hover:bg-red-100",
    icon: faCircleXmark,
  },
  warning: {
    container: "bg-amber-50 border-amber-300 text-amber-950",
    badge: "bg-amber-500 text-white",
    close: "text-amber-700 hover:bg-amber-100",
    icon: faTriangleExclamation,
  },
  info: {
    container: "bg-blue-50 border-blue-300 text-blue-950",
    badge: "bg-blue-500 text-white",
    close: "text-blue-700 hover:bg-blue-100",
    icon: faCircleInfo,
  },
  studio: {
    container: "bg-teal-50 border-teal-300 text-teal-950",
    badge: "bg-teal-500 text-white",
    close: "text-teal-700 hover:bg-teal-100",
    icon: faCheck,
  },
};

const getStyle = (variant) => variantConfig[variant] || variantConfig.info;
</script>

<template>
  <Teleport to="body">
    <div
      aria-live="polite"
      aria-atomic="false"
      class="fixed top-4 right-4 z-[100] w-full max-w-sm px-4 sm:px-0 max-sm:left-0 max-sm:right-0 max-sm:mx-auto pointer-events-none"
    >
      <TransitionGroup
        name="toast-stack"
        tag="div"
        class="flex flex-col gap-2.5"
      >
        <div
          v-for="item in toasts"
          :key="item.id"
          role="status"
          :class="
            clsx(
              'pointer-events-auto rounded-2xl border-2 px-3.5 py-3 shadow-md flex items-start gap-3 transition-all duration-200',
              getStyle(item.variant).container,
            )
          "
        >
          <div
            :class="
              clsx(
                'w-8 h-8 rounded-xl flex items-center justify-center shrink-0',
                getStyle(item.variant).badge,
              )
            "
          >
            <FontAwesomeIcon
              :icon="getStyle(item.variant).icon"
              class="text-sm"
            />
          </div>

          <div class="flex-1 min-w-0 pt-0.5">
            <p
              v-if="item.title"
              class="text-[11px] font-black uppercase tracking-wider leading-tight"
            >
              {{ item.title }}
            </p>
            <p
              v-if="item.message"
              class="text-xs font-bold leading-snug break-words"
            >
              {{ item.message }}
            </p>
          </div>

          <button
            type="button"
            @click="removeToast(item.id)"
            :class="
              clsx(
                'w-7 h-7 rounded-xl flex items-center justify-center shrink-0 transition-colors cursor-pointer',
                getStyle(item.variant).close,
              )
            "
            aria-label="Cerrar notificación"
          >
            <FontAwesomeIcon :icon="faXmark" class="text-xs" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-stack-enter-active,
.toast-stack-leave-active {
  transition: all 0.22s ease;
}

.toast-stack-enter-from {
  opacity: 0;
  transform: translateY(-10px) scale(0.96);
}

.toast-stack-leave-to {
  opacity: 0;
  transform: translateX(16px) scale(0.96);
}

.toast-stack-move {
  transition: transform 0.22s ease;
}
</style>
