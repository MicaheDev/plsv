<script setup>
import { ref, computed, onBeforeUnmount } from "vue";
import { useRoute, useRouter } from "vue-router";
import Button from "@/components/Button.vue";
import Input from "@/components/Input.vue";
import Select from "@/components/Select.vue";
import pb from "@/services/pb";
import { useToast } from "@/stores/toast";
import {
  faArrowLeft,
  faCrop,
  faFilm,
  faCloudArrowUp,
  faImage,
  faShapes,
  faTrash,
  faPlay,
  faPause,
  faRotateRight,
  faVideo,
  faStop,
  faCameraRotate,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";

import { categoryOptions, emotionOptions } from "@/utilities/selects";

const route = useRoute();
const router = useRouter();
const { toast } = useToast();

const signForm = ref({
  gloss: "",
  meaning: "",
  description: "",
  grammatical_category: "NOUN",
  emotion: "NEUTRAL",
});

// Grabación en vivo desde smartphone (13:10)
const isCameraOpen = ref(false);
const isRecordingCamera = ref(false);
const facingMode = ref("user"); // "user" | "environment"
const cameraVideoEl = ref(null);
let cameraStream = null;
let cameraRecorder = null;
let cameraChunks = [];

// Estado del video y recorte temporal A -> B
const rawVideoUrl = ref("");
const rawVideoName = ref("");
const videoInputEl = ref(null);
const videoEl = ref(null);
const previewBoxEl = ref(null);
const isDraggingVideo = ref(false);
const isPlayingPreview = ref(false);
const loopTrimRange = ref(true);

const duration = ref(0);
const trimStart = ref(0);
const trimEnd = ref(0);
const currentPlayTime = ref(0);

const clipDuration = computed(() =>
  Math.max(0, Number((trimEnd.value - trimStart.value).toFixed(2))),
);

// Encuadre 13:10 (520x400) y guías de cabeza / cintura
const zoom = ref(1);
const offsetX = ref(0);
const offsetY = ref(0);
const bgTone = ref("black"); // "black" | "white"
const showDummyOverlay = ref(true);
const showCropGuides = ref(true);

const solidBgColor = computed(() =>
  bgTone.value === "white" ? "#ffffff" : "#000000",
);

// Imágenes multimedia de la seña en PocketBase: `image` y `representation_image`
const signImageFile = ref(null);
const signImagePreview = ref("");
const representationImageFile = ref(null);
const representationImagePreview = ref("");

// Procesamiento y guardado
const processedBlob = ref(null);
const isProcessing = ref(false);
const isSaving = ref(false);
const errorMessage = ref("");

const canProcess = computed(
  () => Boolean(rawVideoUrl.value) && clipDuration.value > 0.05,
);

const stopCameraStream = () => {
  if (cameraRecorder && cameraRecorder.state !== "inactive") {
    try {
      cameraRecorder.stop();
    } catch (_) {}
  }
  cameraRecorder = null;

  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
  }
  isRecordingCamera.value = false;
  isCameraOpen.value = false;
};

const startCamera = async () => {
  errorMessage.value = "";
  stopCameraStream();

  if (!navigator.mediaDevices?.getUserMedia) {
    errorMessage.value =
      "Tu navegador no soporta cámara directa. Puedes seleccionar o arrastrar un video.";
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: facingMode.value,
        width: { ideal: 640 },
        height: { ideal: 480 },
        aspectRatio: { ideal: 13 / 10 },
      },
      audio: false,
    });

    cameraStream = stream;
    isCameraOpen.value = true;

    await new Promise((r) => setTimeout(r, 30));
    if (cameraVideoEl.value) {
      cameraVideoEl.value.srcObject = stream;
      await cameraVideoEl.value.play();
    }
  } catch (err) {
    console.error("Error al abrir cámara:", err);
    errorMessage.value =
      "No se pudo acceder a la cámara. Verifica permisos o usa un archivo de video.";
  }
};

const switchCamera = async () => {
  facingMode.value = facingMode.value === "user" ? "environment" : "user";
  if (isCameraOpen.value) {
    await startCamera();
  }
};

const startRecording = () => {
  if (!cameraStream || isRecordingCamera.value) return;

  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
    ? "video/webm;codecs=vp8"
    : MediaRecorder.isTypeSupported("video/webm")
      ? "video/webm"
      : "";

  cameraChunks = [];
  cameraRecorder = mimeType
    ? new MediaRecorder(cameraStream, {
        mimeType,
        videoBitsPerSecond: 900_000,
      })
    : new MediaRecorder(cameraStream, { videoBitsPerSecond: 900_000 });

  cameraRecorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) cameraChunks.push(ev.data);
  };

  cameraRecorder.onstop = () => {
    const type = cameraRecorder?.mimeType || "video/webm";
    const blob = new Blob(cameraChunks, { type });
    const file = new File([blob], `grabacion_13x10_${Date.now()}.webm`, {
      type,
    });
    stopCameraStream();
    setVideoSource(file);
  };

  cameraRecorder.start();
  isRecordingCamera.value = true;
};

const stopRecording = () => {
  if (cameraRecorder && cameraRecorder.state !== "inactive") {
    cameraRecorder.stop();
  }
  isRecordingCamera.value = false;
};

const setVideoSource = (file) => {
  if (!file || !file.type.startsWith("video/")) {
    errorMessage.value = "Selecciona un archivo de video válido.";
    return;
  }
  errorMessage.value = "";
  if (rawVideoUrl.value) URL.revokeObjectURL(rawVideoUrl.value);
  processedBlob.value = null;
  isPlayingPreview.value = false;
  duration.value = 0;
  trimStart.value = 0;
  trimEnd.value = 0;
  currentPlayTime.value = 0;
  rawVideoName.value = file.name;
  rawVideoUrl.value = URL.createObjectURL(file);
};

const onVideoInputChange = (e) => {
  const file = e.target.files?.[0];
  if (file) setVideoSource(file);
};

const onVideoDrop = (e) => {
  e.preventDefault();
  isDraggingVideo.value = false;
  const file = e.dataTransfer?.files?.[0];
  if (file) setVideoSource(file);
};

const onLoadedMetadata = () => {
  const v = videoEl.value;
  if (!v) return;
  const d = Number((v.duration || 0).toFixed(2));
  duration.value = d;
  trimStart.value = 0;
  trimEnd.value = d;
  currentPlayTime.value = 0;
  v.currentTime = 0;
};

const seekVideoTo = (seconds) => {
  const v = videoEl.value;
  if (!v) return Promise.resolve();

  const maxSec = duration.value > 0 ? duration.value : Number(seconds) || 0;
  const target = Math.max(0, Math.min(Number(seconds) || 0, maxSec));
  currentPlayTime.value = Number(target.toFixed(2));

  if (Math.abs(v.currentTime - target) < 0.02) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      v.removeEventListener("seeked", onSeeked);
      currentPlayTime.value = Number(v.currentTime.toFixed(2));
      resolve();
    };
    const onSeeked = () => finish();
    v.addEventListener("seeked", onSeeked, { once: true });
    v.currentTime = target;
    setTimeout(finish, 200);
  });
};

const togglePlayTrimmedRange = async () => {
  const v = videoEl.value;
  if (!v || isProcessing.value) return;

  if (!v.paused) {
    v.pause();
    isPlayingPreview.value = false;
    return;
  }

  const start = Math.max(0, Number(trimStart.value) || 0);
  const end =
    Number(trimEnd.value) > start
      ? Number(trimEnd.value)
      : duration.value || start + 1;

  if (v.currentTime < start - 0.03 || v.currentTime >= end - 0.02) {
    await seekVideoTo(start);
  }

  try {
    await v.play();
    isPlayingPreview.value = true;
  } catch (e) {
    console.warn("No se pudo iniciar reproducción:", e);
  }
};

const onTimeUpdate = () => {
  const v = videoEl.value;
  if (!v || isProcessing.value) return;

  const now = Number(v.currentTime.toFixed(2));
  currentPlayTime.value = now;

  const start = Math.max(0, Number(trimStart.value) || 0);
  const end = Number(trimEnd.value) || duration.value;

  if (end > start && v.currentTime >= end) {
    if (loopTrimRange.value && !v.paused) {
      v.currentTime = start;
      currentPlayTime.value = start;
    } else {
      v.pause();
      isPlayingPreview.value = false;
      v.currentTime = end;
      currentPlayTime.value = end;
    }
  }
};

const onScrubTimeline = async (e) => {
  const val = Number(e.target.value);
  if (videoEl.value && !videoEl.value.paused) {
    videoEl.value.pause();
    isPlayingPreview.value = false;
  }
  await seekVideoTo(val);
};

const applyTrimChange = async (source = "start") => {
  let s = Number(trimStart.value);
  let e = Number(trimEnd.value);
  const maxD = duration.value > 0 ? duration.value : Math.max(s, e, 0);

  if (Number.isNaN(s) || s < 0) s = 0;
  if (maxD > 0 && s > maxD) s = maxD;

  if (Number.isNaN(e) || e <= s) {
    e =
      maxD > 0
        ? Math.min(maxD, Number((s + 0.2).toFixed(2)))
        : Number((s + 0.2).toFixed(2));
  }
  if (maxD > 0 && e > maxD) e = maxD;

  s = Number(s.toFixed(2));
  e = Number(e.toFixed(2));

  trimStart.value = s;
  trimEnd.value = e;
  processedBlob.value = null;

  if (videoEl.value && !isPlayingPreview.value && !isProcessing.value) {
    await seekVideoTo(source === "end" ? e : s);
  }
};

const resetFraming = () => {
  zoom.value = 1;
  offsetX.value = 0;
  offsetY.value = 0;
};

// Cálculo compartido en proporción 13:10 (520x400)
const computeRectInCanvas = (vw, vh, canvasW, canvasH, pctX, pctY, zoomVal) => {
  const safeVw = vw || canvasW;
  const safeVh = vh || canvasH;
  const safeZoom = Math.max(0.1, Number(zoomVal) || 1);
  const safeX = Number(pctX) || 0;
  const safeY = Number(pctY) || 0;

  const baseCoverRatio = Math.max(canvasW / safeVw, canvasH / safeVh);
  const drawW = safeVw * baseCoverRatio * safeZoom;
  const drawH = safeVh * baseCoverRatio * safeZoom;

  const cx = canvasW / 2 + (safeX / 100) * canvasW;
  const cy = canvasH / 2 + (safeY / 100) * canvasH;

  return {
    x: cx - drawW / 2,
    y: cy - drawH / 2,
    w: drawW,
    h: drawH,
  };
};

const videoPreviewStyle = computed(() => {
  const vw = videoEl.value?.videoWidth || 520;
  const vh = videoEl.value?.videoHeight || 400;
  const boxW = previewBoxEl.value?.clientWidth || 325;
  const boxH = previewBoxEl.value?.clientHeight || 250;

  const rect = computeRectInCanvas(
    vw,
    vh,
    boxW,
    boxH,
    offsetX.value,
    offsetY.value,
    zoom.value,
  );

  return {
    position: "absolute",
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.w}px`,
    height: `${rect.h}px`,
    maxWidth: "none",
  };
});

// Exporta el tramo [A -> B] en 13:10 (520x400 @ 30fps) con fondo estático
const processVideo13x10_30fps = async () => {
  const srcVideo = videoEl.value;
  if (!srcVideo || !canProcess.value) return;

  await applyTrimChange("start");
  if (!videoEl.value.paused) {
    videoEl.value.pause();
  }
  isPlayingPreview.value = false;
  isProcessing.value = true;
  errorMessage.value = "";
  processedBlob.value = null;

  const targetW = 520;
  const targetH = 400;
  const fps = 30;

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");

  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
    ? "video/webm;codecs=vp9"
    : "video/webm";

  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 950_000,
  });

  const chunks = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const wasMuted = srcVideo.muted;
  srcVideo.muted = true;
  await seekVideoTo(Number(trimStart.value));

  const recordingDone = new Promise((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
  });

  recorder.start();
  await srcVideo.play();

  const endSec = Number(trimEnd.value);

  const drawFrame = () => {
    if (srcVideo.paused || srcVideo.ended || srcVideo.currentTime >= endSec) {
      srcVideo.pause();
      if (recorder.state !== "inactive") recorder.stop();
      return;
    }

    ctx.fillStyle = solidBgColor.value;
    ctx.fillRect(0, 0, targetW, targetH);

    const rect = computeRectInCanvas(
      srcVideo.videoWidth,
      srcVideo.videoHeight,
      targetW,
      targetH,
      offsetX.value,
      offsetY.value,
      zoom.value,
    );

    ctx.drawImage(srcVideo, rect.x, rect.y, rect.w, rect.h);

    requestAnimationFrame(drawFrame);
  };

  requestAnimationFrame(drawFrame);

  const finalBlob = await recordingDone;
  srcVideo.muted = wasMuted;
  processedBlob.value = finalBlob;
  isProcessing.value = false;
};

// Manejo de imágenes `image` y `representation_image`
const handleSignImageSelect = (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (signImagePreview.value) URL.revokeObjectURL(signImagePreview.value);
  signImageFile.value = file;
  signImagePreview.value = URL.createObjectURL(file);
};

const clearSignImage = () => {
  if (signImagePreview.value) URL.revokeObjectURL(signImagePreview.value);
  signImageFile.value = null;
  signImagePreview.value = "";
};

const handleRepresentationImageSelect = (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (representationImagePreview.value)
    URL.revokeObjectURL(representationImagePreview.value);
  representationImageFile.value = file;
  representationImagePreview.value = URL.createObjectURL(file);
};

const clearRepresentationImage = () => {
  if (representationImagePreview.value)
    URL.revokeObjectURL(representationImagePreview.value);
  representationImageFile.value = null;
  representationImagePreview.value = "";
};

const handleSaveSign = async () => {
  isSaving.value = true;
  errorMessage.value = "";

  try {
    const formData = new FormData();
    formData.append("gloss", signForm.value.gloss);
    formData.append("meaning", signForm.value.meaning);
    formData.append("description", signForm.value.description);
    formData.append(
      "grammatical_category",
      signForm.value.grammatical_category,
    );
    formData.append("emotion", signForm.value.emotion || "NEUTRAL");

    if (processedBlob.value) {
      const ext = processedBlob.value.type.includes("webp") ? "webp" : "webm";
      const videoOut = new File(
        [processedBlob.value],
        `sign_13x10_${Date.now()}.${ext}`,
        { type: processedBlob.value.type },
      );
      formData.append("video", videoOut);
    }

    if (signImageFile.value) {
      formData.append("image", signImageFile.value);
    }

    if (representationImageFile.value) {
      formData.append("representation_image", representationImageFile.value);
    }

    const newSign = await pb.collection("signs").create(formData);
    sessionStorage.setItem("studio_newly_created_sign_id", newSign.id);
    toast.success("Seña creada correctamente.", "Seña registrada");

    const returnTo = route.query.returnTo || "/studio/route";
    router.push(returnTo);
  } catch (err) {
    console.error("Error al guardar seña:", err);
    const msg =
      err?.data?.message || err?.message || "No se pudo guardar la seña.";
    errorMessage.value = msg;
    toast.error(msg);
  } finally {
    isSaving.value = false;
  }
};

const handleCancel = () => {
  stopCameraStream();
  const returnTo = route.query.returnTo || "/studio/route";
  router.push(returnTo);
};

onBeforeUnmount(() => {
  stopCameraStream();
  if (rawVideoUrl.value) URL.revokeObjectURL(rawVideoUrl.value);
  if (signImagePreview.value) URL.revokeObjectURL(signImagePreview.value);
  if (representationImagePreview.value)
    URL.revokeObjectURL(representationImagePreview.value);
});
</script>

<template>
  <header class="w-full max-w-2xl mx-auto flex justify-between px-4 py-4 max-lg:py-0 border-gray-300 h-15 flex items-center max-lg:shrink-0 max-lg:w-full max-lg:bg-white">

    <div class="flex items-center gap-3">
      <button
        type="button"
        @click="handleCancel"
        class="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
      >
        <FontAwesomeIcon :icon="faArrowLeft" />
      </button>
      <div>
        <span class="text-[10px] font-black text-teal-600 uppercase"
          >Studio • Señas</span
        >
        <h1 class="font-black text-sm text-teal-950">Nueva Seña</h1>
      </div>
    </div>
  </header>

  <main class="w-full overflow-y-auto max-w-2xl mx-auto h-full pb-28">
    <!-- Captura en Smartphone + Recorte A -> B en 13:10 -->
    <section class="bg-white p-4 space-y-4 border-b-2 border-slate-100">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="font-black text-teal-950 text-sm flex items-center gap-2">
          <FontAwesomeIcon :icon="faFilm" class="text-teal-600" />
          <span>Video de la Seña (13:10)</span>
        </h2>

        <div class="flex flex-wrap items-center gap-3">
       
          <label
            class="text-xs font-black text-teal-700 flex items-center gap-1.5 cursor-pointer"
          >
            <input
              type="checkbox"
              v-model="showDummyOverlay"
              class="accent-teal-600"
            />
            <span>Guía cabeza/cintura</span>
          </label>
        </div>
      </div>

      <!-- Acciones de Grabación Directa en Smartphone -->
      <div class="flex flex-wrap items-center gap-2">
        <button
          v-if="!isCameraOpen"
          type="button"
          @click="startCamera"
          class="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black flex items-center gap-2 cursor-pointer transition-colors"
        >
          <FontAwesomeIcon :icon="faVideo" />
          <span>Grabar con Cámara (13:10)</span>
        </button>

        <template v-else>
          <button
            v-if="!isRecordingCamera"
            type="button"
            @click="startRecording"
            class="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center gap-2 cursor-pointer transition-colors"
          >
            <FontAwesomeIcon :icon="faVideo" />
            <span>Iniciar Grabación</span>
          </button>

          <button
            v-else
            type="button"
            @click="stopRecording"
            class="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center gap-2 cursor-pointer transition-colors"
          >
            <FontAwesomeIcon :icon="faStop" class="text-rose-400" />
            <span>Detener y Editar Tramo</span>
          </button>

          <button
            type="button"
            @click="switchCamera"
            class="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <FontAwesomeIcon :icon="faCameraRotate" />
            <span>Voltear</span>
          </button>

          <button
            type="button"
            @click="stopCameraStream"
            class="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-black cursor-pointer"
          >
            Cerrar cámara
          </button>
        </template>
      </div>

      <!-- Visor de Cámara en Vivo con Guías en Tiempo Real (13:10) -->
      <div v-if="isCameraOpen" class="space-y-2">
        <div class="flex justify-center">
          <div
            class="relative w-full max-w-sm aspect-[13/10] rounded-2xl overflow-hidden bg-slate-950 border-2 border-teal-500 select-none"
          >
            <video
              ref="cameraVideoEl"
              autoplay
              playsinline
              muted
              class="w-full h-full object-cover"
            />

            
            <!-- Líneas horizontales en tiempo real: Cabeza y Cintura -->
            <div
              v-if="showDummyOverlay"
              class="pointer-events-none absolute inset-0 z-20"
            >
              <div
                class="absolute inset-x-0 top-[4%] border-t-2 border-dashed border-amber-400 flex justify-end pr-2"
              >
                <span
                  class="text-[9px] font-black uppercase text-amber-200 bg-slate-950/80 px-1.5 rounded"
                >
                  Cabeza
                </span>
              </div>

              <div
                class="absolute inset-x-0 top-[99.8%] border-t-2 border-dashed border-teal-400 flex justify-end pr-2"
              >
                <span
                  class="text-[9px] absolute bottom-full font-black uppercase text-teal-200 bg-slate-950/80 px-1.5 rounded"
                >
                  Cintura
                </span>
              </div>
            </div>

            <span
              v-if="isRecordingCamera"
              class="absolute top-2.5 left-2.5 z-20 px-2.5 py-1 rounded-full bg-rose-600 text-white text-[10px] font-black uppercase tracking-wider"
            >
              Grabando...
            </span>
          </div>
        </div>
        <p class="text-[11px] font-bold text-center text-slate-500">
          Coloca el teléfono en horizontal y alinea cabeza y cintura entre las
          líneas guía.
        </p>
      </div>

      <!-- Dropzone alternativo si ya tienes un video grabado -->
      <div
        v-if="!isCameraOpen"
        @dragover.prevent="isDraggingVideo = true"
        @dragleave.prevent="isDraggingVideo = false"
        @drop="onVideoDrop"
        @click="videoInputEl?.click()"
        :class="[
          'rounded-2xl border-2 border-dashed p-4 text-center cursor-pointer transition-all select-none',
          isDraggingVideo
            ? 'border-teal-600 bg-teal-50 scale-[1.01]'
            : 'border-slate-300 bg-slate-50 hover:border-teal-500 hover:bg-teal-50/40',
        ]"
      >
        <input
          ref="videoInputEl"
          type="file"
          accept="video/*"
          @change="onVideoInputChange"
          class="hidden"
        />
        <div class="flex flex-col items-center gap-1.5">
          <div
            class="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center"
          >
            <FontAwesomeIcon :icon="faCloudArrowUp" class="text-lg" />
          </div>
          <p class="text-xs font-black text-teal-950">
            {{
              rawVideoName
                ? `Video listo para recortar: ${rawVideoName}`
                : "O selecciona / arrastra un video ya grabado"
            }}
          </p>
          <p class="text-[11px] font-bold text-slate-500">
            Exportación ligera 520x400 (13:10) a 30fps • Enfocado en recortar
            inicio y fin
          </p>
        </div>
      </div>

      <!-- Vista Previa 13:10 + Recorte de Inicio (A) y Fin (B) -->
      <div v-if="rawVideoUrl && !isCameraOpen" class="space-y-3">
        <div class="flex justify-center">
          <div
            ref="previewBoxEl"
            class="relative w-full max-w-sm aspect-[13/10] rounded-2xl overflow-hidden border-2 border-slate-300 select-none shrink-0"
            :style="{ backgroundColor: solidBgColor }"
          >
            <video
              ref="videoEl"
              :src="rawVideoUrl"
              @loadedmetadata="onLoadedMetadata"
              @timeupdate="onTimeUpdate"
              @play="isPlayingPreview = true"
              @pause="isPlayingPreview = false"
              playsinline
              :style="videoPreviewStyle"
              class="transition-none"
            />

           

            <!-- Líneas horizontales: Cabeza y Cintura -->
            <div
              v-if="showDummyOverlay"
              class="pointer-events-none absolute inset-0 z-20"
            >
              <div
                class="absolute inset-x-0 top-[4%] border-t-2 border-dashed border-amber-400 flex justify-end pr-2"
              >
                <span
                  class="text-[9px] font-black uppercase text-amber-200 bg-slate-950/80 px-1.5 rounded"
                >
                  Cabeza
                </span>
              </div>

              <div
                class="absolute inset-x-0 top-[99.8%] border-t-2 border-dashed border-teal-400 flex justify-end pr-2"
              >
                <span
                  class="text-[9px] absolute bottom-full font-black uppercase text-teal-200 bg-slate-950/80 px-1.5 rounded"
                >
                  Cintura
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- Barra de Reproducción del Tramo A -> B -->
        <div
          class="p-3 rounded-2xl bg-slate-900 text-white space-y-2 border-2 border-slate-700"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              @click="togglePlayTrimmedRange"
              class="px-3 py-1.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <FontAwesomeIcon
                :icon="isPlayingPreview ? faPause : faPlay"
              />
              <span>{{
                isPlayingPreview ? "Pausar tramo" : "Reproducir"
              }}</span>
            </button>

            <label
              class="text-[11px] font-bold text-slate-300 flex items-center gap-1.5 cursor-pointer"
            >
              <input
                type="checkbox"
                v-model="loopTrimRange"
                class="accent-teal-400"
              />
              <FontAwesomeIcon :icon="faRotateRight" class="text-teal-400" />
              <span>Repetir</span>
            </label>

            <span class="text-[11px] font-mono font-bold text-teal-300">
              {{ currentPlayTime.toFixed(2) }}s /
              {{ Number(trimEnd).toFixed(2) }}s (Total:
              {{ duration.toFixed(2) }}s)
            </span>
          </div>

          <input
            type="range"
            min="0"
            :max="duration || 0"
            step="0.05"
            :value="currentPlayTime"
            @input="onScrubTimeline"
            class="w-full accent-teal-400"
          />

          <div
            class="flex items-center justify-between text-[11px] font-bold text-slate-400"
          >
            <span>
              Inicio: {{ Number(trimStart).toFixed(2) }}s → Fin:
              {{ Number(trimEnd).toFixed(2) }}s
            </span>
            <span class="text-teal-300">Clip: {{ clipDuration }}s</span>
          </div>
        </div>

        <!-- Controles: Recorte de Inicio y Fin + Ajuste Fino Opcional -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <!-- Recorte de Tiempo (A y B) -->
          <div
            class="p-3.5 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-3"
          >
            <div class="flex items-center justify-between">
              <p
                class="text-xs font-black text-teal-950 flex items-center gap-1.5"
              >
                <FontAwesomeIcon :icon="faCrop" class="text-teal-600" />
                <span>Recortar Inicio y Fin</span>
              </p>
              <span class="text-[11px] font-black text-teal-700"
                >{{ clipDuration }}s</span
              >
            </div>

            <!-- Inicio A -->
            <div class="space-y-1">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-bold text-slate-600"
                  >Inicio (s)</label
                >
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  :max="duration || 9999"
                  v-model.number="trimStart"
                  @input="applyTrimChange('start')"
                  @change="applyTrimChange('start')"
                  class="w-20 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-black text-slate-800 text-right focus:border-teal-600 focus:outline-none"
                />
              </div>
              <input
                type="range"
                min="0"
                :max="duration || 0"
                step="0.05"
                v-model.number="trimStart"
                @input="applyTrimChange('start')"
                class="w-full accent-teal-600"
              />
            </div>

            <!-- Fin B -->
            <div class="space-y-1">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-bold text-slate-600"
                  >Fin (s)</label
                >
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  :max="duration || 9999"
                  v-model.number="trimEnd"
                  @input="applyTrimChange('end')"
                  @change="applyTrimChange('end')"
                  class="w-20 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-black text-slate-800 text-right focus:border-teal-600 focus:outline-none"
                />
              </div>
              <input
                type="range"
                min="0"
                :max="duration || 0"
                step="0.05"
                v-model.number="trimEnd"
                @input="applyTrimChange('end')"
                class="w-full accent-teal-600"
              />
            </div>
          </div>

          <!-- Ajuste Fino Opcional (13:10) -->
          <div
            class="p-3.5 rounded-2xl bg-slate-50 border-2 border-slate-200 space-y-2.5"
          >
            <div class="flex items-center justify-between">
              <p class="text-xs font-black text-teal-950">
                Ajuste Encuadre (13:10)
              </p>
              <button
                type="button"
                @click="resetFraming"
                class="text-[11px] font-black text-teal-700 hover:underline cursor-pointer"
              >
                Restablecer
              </button>
            </div>

            <div class="space-y-1">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] font-bold text-slate-600">Zoom</span>
                <input
                  type="number"
                  step="0.05"
                  min="0.5"
                  max="3"
                  v-model.number="zoom"
                  class="w-20 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-black text-slate-800 text-right focus:border-teal-600 focus:outline-none"
                />
              </div>
              <input
                type="range"
                min="0.8"
                max="2.5"
                step="0.05"
                v-model.number="zoom"
                class="w-full accent-teal-600"
              />
            </div>

            <div class="space-y-1">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] font-bold text-slate-600"
                  >Mover X (%)</span
                >
                <input
                  type="number"
                  step="1"
                  min="-100"
                  max="100"
                  v-model.number="offsetX"
                  class="w-20 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-black text-slate-800 text-right focus:border-teal-600 focus:outline-none"
                />
              </div>
              <input
                type="range"
                min="-50"
                max="50"
                step="1"
                v-model.number="offsetX"
                class="w-full accent-teal-600"
              />
            </div>

            <div class="space-y-1">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] font-bold text-slate-600"
                  >Mover Y (%)</span
                >
                <input
                  type="number"
                  step="1"
                  min="-100"
                  max="100"
                  v-model.number="offsetY"
                  class="w-20 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-black text-slate-800 text-right focus:border-teal-600 focus:outline-none"
                />
              </div>
              <input
                type="range"
                min="-50"
                max="50"
                step="1"
                v-model.number="offsetY"
                class="w-full accent-teal-600"
              />
            </div>

            <div class="flex items-center justify-between gap-2 pt-0.5">
              <span class="text-[11px] font-bold text-slate-600"
                >Fondo estático</span
              >
              <select
                v-model="bgTone"
                class="text-xs font-bold rounded-xl border border-slate-300 px-2.5 py-1 bg-white"
              >
                <option value="black">Negro</option>
                <option value="white">Blanco</option>
              </select>
            </div>
          </div>
        </div>

        <Button
          type="button"
          variant="studio"
          class="w-full"
          :disabled="!canProcess || isProcessing"
          @click="processVideo13x10_30fps"
        >
          {{
            isProcessing ? "Generando clip 13:10..." : "Generar Clip (13:10)"
          }}
        </Button>

        <p
          v-if="processedBlob"
          class="text-xs font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl"
        >
          Clip 13:10 generado ({{
            (processedBlob.size / (1024 * 1024)).toFixed(2)
          }}
          MB) listo para guardar.
        </p>
      </div>
    </section>

    <!-- Imágenes de Apoyo (Mobile-First): `image` y `representation_image` -->
    <section class="bg-white p-4 space-y-4 border-b-2 border-slate-100">
      <h2 class="font-black text-teal-950 text-sm">
        Imágenes de Apoyo de la Seña
      </h2>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <!-- Campo `image` -->
        <div
          class="p-3.5 rounded-2xl border-2 border-slate-200 bg-slate-50 flex flex-col justify-between gap-3"
        >
          <div class="space-y-1">
            <label
              class="text-xs font-black text-teal-950 flex items-center gap-1.5"
            >
              <FontAwesomeIcon :icon="faImage" class="text-teal-600" />
              <span>Imagen de ejecución</span>
            </label>
            <p class="text-[11px] font-bold text-slate-500">
              Manos o guía de movimiento para realizar la seña.
            </p>
          </div>

          <div
            v-if="signImagePreview"
            class="relative rounded-xl overflow-hidden border border-slate-200 bg-white aspect-video"
          >
            <img
              :src="signImagePreview"
              alt="Imagen de ejecución"
              class="w-full h-full object-cover"
            />
            <button
              type="button"
              @click="clearSignImage"
              class="absolute top-2 right-2 w-7 h-7 rounded-lg bg-red-600 text-white flex items-center justify-center shadow cursor-pointer"
              title="Quitar imagen"
            >
              <FontAwesomeIcon :icon="faTrash" class="text-xs" />
            </button>
          </div>

          <label
            class="w-full py-2.5 px-3 rounded-xl bg-white border-2 border-teal-200 hover:border-teal-500 text-teal-800 text-xs font-black text-center cursor-pointer transition-colors"
          >
            {{ signImageFile ? "Cambiar imagen" : "Seleccionar imagen" }}
            <input
              type="file"
              accept="image/*"
              @change="handleSignImageSelect"
              class="hidden"
            />
          </label>
        </div>

        <!-- Campo `representation_image` -->
        <div
          class="p-3.5 rounded-2xl border-2 border-slate-200 bg-slate-50 flex flex-col justify-between gap-3"
        >
          <div class="space-y-1">
            <label
              class="text-xs font-black text-teal-950 flex items-center gap-1.5"
            >
              <FontAwesomeIcon :icon="faShapes" class="text-teal-600" />
              <span>Imagen de representación</span>
            </label>
            <p class="text-[11px] font-bold text-slate-500">
              Dibujo o foto del concepto (ej. una manzana).
            </p>
          </div>

          <div
            v-if="representationImagePreview"
            class="relative rounded-xl overflow-hidden border border-slate-200 bg-white aspect-video"
          >
            <img
              :src="representationImagePreview"
              alt="Imagen de representación"
              class="w-full h-full object-cover"
            />
            <button
              type="button"
              @click="clearRepresentationImage"
              class="absolute top-2 right-2 w-7 h-7 rounded-lg bg-red-600 text-white flex items-center justify-center shadow cursor-pointer"
              title="Quitar representación"
            >
              <FontAwesomeIcon :icon="faTrash" class="text-xs" />
            </button>
          </div>

          <label
            class="w-full py-2.5 px-3 rounded-xl bg-white border-2 border-teal-200 hover:border-teal-500 text-teal-800 text-xs font-black text-center cursor-pointer transition-colors"
          >
            {{
              representationImageFile
                ? "Cambiar representación"
                : "Seleccionar representación"
            }}
            <input
              type="file"
              accept="image/*"
              @change="handleRepresentationImageSelect"
              class="hidden"
            />
          </label>
        </div>
      </div>
    </section>

    <!-- Datos de la Seña -->
    <form @submit.prevent="handleSaveSign" class="bg-white p-4 space-y-4">
      <h2 class="font-black text-teal-950 text-sm">Datos de la Seña</h2>

      <Input
        v-model="signForm.gloss"
        variant="studio"
        placeholder="Ej. MANZANA"
        required
      >
        Glosa
      </Input>

      <Input
        v-model="signForm.meaning"
        variant="studio"
        placeholder="Ej. Fruta manzana"
        required
      >
        Significado
      </Input>

      <Select
        v-model="signForm.grammatical_category"
        :options="categoryOptions"
        variant="studio"
        required
      >
        Categoría Gramatical
      </Select>

      <Select
        v-model="signForm.emotion"
        :options="emotionOptions"
        variant="studio"
        required
      >
        Emoción / Expresión No Manual
      </Select>

      <div class="flex flex-col gap-1.5">
        <label class="font-black text-teal-900 text-sm">Descripción</label>
        <textarea
          v-model="signForm.description"
          rows="2"
          class="px-4 py-2 resize-none rounded-2xl w-full text-sm font-bold border-2 border-slate-200 bg-gray-50 focus:border-teal-600 focus:outline-none"
          placeholder="Detalle de ejecución..."
        />
      </div>

      <div
        v-if="errorMessage"
        class="bg-red-100 border border-red-400 text-red-700 px-4 py-2 rounded-xl text-xs font-bold"
      >
        {{ errorMessage }}
      </div>

      <Button
        type="submit"
        variant="studio"
        class="w-full"
        :disabled="isSaving || isProcessing"
      >
        {{ isSaving ? "Guardando..." : "Guardar Seña" }}
      </Button>
    </form>
  </main>
</template>
```[cite: 8]