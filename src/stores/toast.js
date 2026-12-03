import { ref } from "vue";

const toasts = ref([]);
const timers = new Map();
let nextToastId = 1;

const MAX_STACK = 5;

const removeToast = (id) => {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
  toasts.value = toasts.value.filter((t) => t.id !== id);
};

const addToast = ({
  title = "",
  message = "",
  variant = "info",
  duration = 3500,
} = {}) => {
  const id = nextToastId++;
  const entry = {
    id,
    title,
    message,
    variant,
  };

  // Mantiene un stack acotado para evitar saturar la pantalla
  if (toasts.value.length >= MAX_STACK) {
    const oldest = toasts.value[0];
    if (oldest) removeToast(oldest.id);
  }

  toasts.value = [...toasts.value, entry];

  if (duration > 0) {
    const timer = setTimeout(() => {
      removeToast(id);
    }, duration);
    timers.set(id, timer);
  }

  return id;
};

const clearToasts = () => {
  for (const timer of timers.values()) {
    clearTimeout(timer);
  }
  timers.clear();
  toasts.value = [];
};

const toast = {
  show: addToast,
  success: (message, title = "Éxito", duration = 3200) =>
    addToast({ title, message, variant: "success", duration }),
  error: (message, title = "Error", duration = 4500) =>
    addToast({ title, message, variant: "error", duration }),
  warning: (message, title = "Atención", duration = 3800) =>
    addToast({ title, message, variant: "warning", duration }),
  info: (message, title = "Información", duration = 3200) =>
    addToast({ title, message, variant: "info", duration }),
  studio: (message, title = "Studio", duration = 3200) =>
    addToast({ title, message, variant: "studio", duration }),
};

export function useToast() {
  return {
    toasts,
    addToast,
    removeToast,
    clearToasts,
    toast,
  };
}
