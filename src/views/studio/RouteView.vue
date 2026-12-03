<script setup>
import { ref, watch, onMounted, onUnmounted } from "vue";
import { useRouter } from "vue-router";
import Button from "@/components/Button.vue";
import Input from "@/components/Input.vue";
import Select from "@/components/Select.vue";
import Modal from "@/components/Modal.vue";
import BottomSheet from "@/components/BottomSheet.vue";
import Switch from "@/components/Switch.vue";
import pb from "@/services/pb";
import { useToast } from "@/stores/toast";
import {
  faPlus,
  faBookOpen,
  faStar,
  faGem,
  faClock,
  faEllipsisVertical,
  faPen,
  faTrash,
  faArrowUp,
  faArrowDown,
  faDumbbell,
  faFlagCheckered,
  faHands,
  faGamepad,
  faPencil,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import clsx from "clsx";

const router = useRouter();
const { toast } = useToast();

// Nivel seleccionado (A1 por defecto)
const selectedLevel = ref("a1");

const levelOptions = [
  { label: "Nivel A1", value: "a1" },
  { label: "Nivel A2", value: "a2" },
  { label: "Nivel B1", value: "b1" },
  { label: "Nivel B2", value: "b2" },
];

// Opciones de colores para la lección
const colorOptions = [
  { label: "Rojo (Red)", value: "red" },
  { label: "Azul (Blue)", value: "blue" },
  { label: "Amarillo (Yellow)", value: "yellow" },
  { label: "Verde (Green)", value: "green" },
  { label: "Marrón (Brown)", value: "brown" },
  { label: "Gris (Gray)", value: "gray" },
  { label: "Morado (Purple)", value: "purple" },
  { label: "Rosa (Pink)", value: "pink" },
  { label: "Naranja (Orange)", value: "orange" },
];

const availableIcons = [
  { name: "faBookOpen", icon: faBookOpen, label: "Libro" },
  { name: "faDumbbell", icon: faDumbbell, label: "Pesas" },
  { name: "faFlagCheckered", icon: faFlagCheckered, label: "Bandera" },
  { name: "faHands", icon: faHands, label: "Manos" },
  { name: "faGamepad", icon: faGamepad, label: "Juego" },
];

const getIconComponent = (iconName) => {
  const found = availableIcons.find((i) => i.name === iconName);
  return found ? found.icon : faBookOpen;
};

// Estados de datos
const modules = ref([]);
const lessonsByModule = ref({});

// Estados de Modales y Edición
const isModuleSheetOpen = ref(false);
const isLessonSheetOpen = ref(false);
const isIconModalOpen = ref(false);
const activeModuleIdForLesson = ref(null);
const editingModuleId = ref(null);
const editingLessonId = ref(null);
const activeDropdownId = ref(null);
const activeLessonDropdownId = ref(null);

// Formulario de Módulo
const moduleForm = ref({
  title: "",
  description: "",
  position: 1,
  is_published: true,
});

// Formulario de Lección
const lessonForm = ref({
  title: "",
  icon: "faBookOpen",
  color: "green",
  xp_reward: 10,
  gems_reward: 5,
  estimated_duration: 5,
  position: 1,
  is_published: true,
});

// Cargar módulos y lecciones asociadas según el nivel seleccionado
const fetchModulesAndLessons = async () => {
  try {
    const moduleRecords = await pb.collection("modules").getFullList({
      filter: `mcer_level = "${selectedLevel.value}"`,
      sort: "position",
    });
    modules.value = moduleRecords;

    if (moduleRecords.length > 0) {
      const moduleIdsFilter = moduleRecords
        .map((m) => `module_id = "${m.id}"`)
        .join(" || ");

      const lessonRecords = await pb.collection("lessons").getFullList({
        filter: moduleIdsFilter,
        sort: "position",
      });

      const grouped = {};
      moduleRecords.forEach((m) => {
        grouped[m.id] = [];
      });
      lessonRecords.forEach((lesson) => {
        if (grouped[lesson.module_id]) {
          grouped[lesson.module_id].push(lesson);
        }
      });

      lessonsByModule.value = grouped;
    } else {
      lessonsByModule.value = {};
    }
  } catch (error) {
    console.error("Error al cargar la ruta pedagógica:", error);
  }
};

watch(selectedLevel, () => {
  fetchModulesAndLessons();
});

onMounted(() => {
  fetchModulesAndLessons();
  document.addEventListener("click", closeDropdowns);
});

onUnmounted(() => {
  document.removeEventListener("click", closeDropdowns);
});

const closeDropdowns = () => {
  activeDropdownId.value = null;
  activeLessonDropdownId.value = null;
};

const toggleDropdown = (modId, event) => {
  event.stopPropagation();
  activeLessonDropdownId.value = null;
  activeDropdownId.value = activeDropdownId.value === modId ? null : modId;
};

const toggleLessonDropdown = (lessonId, event) => {
  event.stopPropagation();
  activeDropdownId.value = null;
  activeLessonDropdownId.value =
    activeLessonDropdownId.value === lessonId ? null : lessonId;
};

// --- CRUD MÓDULOS ---

const openNewModuleSheet = () => {
  editingModuleId.value = null;
  const nextPos = modules.value.length + 1;
  moduleForm.value = {
    title: "",
    description: "",
    position: nextPos,
    is_published: true,
  };
  isModuleSheetOpen.value = true;
};

const openEditModuleSheet = (mod, event) => {
  event.stopPropagation();
  activeDropdownId.value = null;
  editingModuleId.value = mod.id;
  moduleForm.value = {
    title: mod.title,
    description: mod.description,
    position: mod.position,
    is_published: mod.is_published,
  };
  isModuleSheetOpen.value = true;
};

const saveModule = async () => {
  const isEditing = Boolean(editingModuleId.value);
  try {
    if (isEditing) {
      await pb.collection("modules").update(editingModuleId.value, {
        title: moduleForm.value.title,
        description: moduleForm.value.description,
        position: Number(moduleForm.value.position),
        is_published: moduleForm.value.is_published,
      });
    } else {
      await pb.collection("modules").create({
        title: moduleForm.value.title,
        description: moduleForm.value.description,
        position: Number(moduleForm.value.position),
        mcer_level: selectedLevel.value,
        is_published: moduleForm.value.is_published,
      });
    }

    isModuleSheetOpen.value = false;
    editingModuleId.value = null;
    await fetchModulesAndLessons();
    toast.success(
      isEditing
        ? "Módulo actualizado correctamente."
        : "Módulo creado correctamente.",
      isEditing ? "Módulo actualizado" : "Módulo creado",
    );
  } catch (error) {
    console.error("Error al guardar el módulo:", error);
    toast.error("Hubo un error al guardar el módulo.");
  }
};

const deleteModule = async (modId, event) => {
  event.stopPropagation();
  activeDropdownId.value = null;

  if (
    !confirm(
      "¿Estás seguro de eliminar este módulo? Se eliminarán también todas sus lecciones.",
    )
  )
    return;

  try {
    const lessonsToDelete = lessonsByModule.value[modId] || [];
    for (const l of lessonsToDelete) {
      await pb.collection("lessons").delete(l.id);
    }

    await pb.collection("modules").delete(modId);
    await fetchModulesAndLessons();
    toast.success("Módulo y sus lecciones eliminados.", "Módulo eliminado");
  } catch (error) {
    console.error("Error al eliminar el módulo:", error);
    toast.error("No se pudo eliminar el módulo.");
  }
};

const moveModulePosition = async (index, direction, event) => {
  event.stopPropagation();
  activeDropdownId.value = null;

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= modules.value.length) return;

  const currentMod = modules.value[index];
  const targetMod = modules.value[targetIndex];

  try {
    await pb
      .collection("modules")
      .update(currentMod.id, { position: targetMod.position });
    await pb
      .collection("modules")
      .update(targetMod.id, { position: currentMod.position });
    await fetchModulesAndLessons();
    toast.studio("Orden de módulos actualizado.");
  } catch (error) {
    console.error("Error al reordenar módulos:", error);
    toast.error("No se pudo reordenar el módulo.");
  }
};

// --- CRUD LECCIONES ---

const openNewLessonSheet = (moduleId, targetPosition = null) => {
  editingLessonId.value = null;
  activeModuleIdForLesson.value = moduleId;
  const currentLessons = lessonsByModule.value[moduleId] || [];

  const nextPos =
    targetPosition !== null ? targetPosition : currentLessons.length + 1;

  lessonForm.value = {
    title: "",
    icon: "faBookOpen",
    xp_reward: 10,
    color: "green",
    gems_reward: 5,
    estimated_duration: 5,
    position: nextPos,
    is_published: true,
  };

  isLessonSheetOpen.value = true;
};

const openEditLessonSheet = (lesson, event) => {
  event.stopPropagation();
  activeLessonDropdownId.value = null;
  editingLessonId.value = lesson.id;
  activeModuleIdForLesson.value = lesson.module_id;

  lessonForm.value = {
    title: lesson.title || "",
    icon: lesson.icon || "faBookOpen",
    color: lesson.color || "green",
    xp_reward: lesson.xp_reward ?? 10,
    gems_reward: lesson.gems_reward ?? 5,
    estimated_duration: lesson.estimated_duration ?? 5,
    position: lesson.position ?? 1,
    is_published: Boolean(lesson.is_published),
  };

  isLessonSheetOpen.value = true;
};

const selectIcon = (iconName) => {
  lessonForm.value.icon = iconName;
  isIconModalOpen.value = false;
};

const saveLesson = async () => {
  if (!activeModuleIdForLesson.value) return;

  const isEditing = Boolean(editingLessonId.value);
  const targetPos = Number(lessonForm.value.position);

  try {
    if (isEditing) {
      await pb.collection("lessons").update(editingLessonId.value, {
        module_id: activeModuleIdForLesson.value,
        title: lessonForm.value.title,
        icon: lessonForm.value.icon,
        xp_reward: Number(lessonForm.value.xp_reward),
        color: lessonForm.value.color,
        gems_reward: Number(lessonForm.value.gems_reward),
        estimated_duration: Number(lessonForm.value.estimated_duration),
        position: targetPos,
        is_published: lessonForm.value.is_published,
      });
    } else {
      const currentLessons =
        lessonsByModule.value[activeModuleIdForLesson.value] || [];

      for (const l of currentLessons) {
        if (l.position >= targetPos) {
          await pb
            .collection("lessons")
            .update(l.id, { position: l.position + 1 });
        }
      }

      await pb.collection("lessons").create({
        module_id: activeModuleIdForLesson.value,
        title: lessonForm.value.title,
        icon: lessonForm.value.icon,
        xp_reward: Number(lessonForm.value.xp_reward),
        color: lessonForm.value.color,
        gems_reward: Number(lessonForm.value.gems_reward),
        estimated_duration: Number(lessonForm.value.estimated_duration),
        position: targetPos,
        is_published: lessonForm.value.is_published,
      });
    }

    isLessonSheetOpen.value = false;
    editingLessonId.value = null;
    await fetchModulesAndLessons();
    toast.success(
      isEditing
        ? "Lección actualizada correctamente."
        : "Lección creada correctamente.",
      isEditing ? "Lección actualizada" : "Lección creada",
    );
  } catch (error) {
    console.error("Error al guardar la lección:", error);
    toast.error("Hubo un error al guardar la lección.");
  }
};

// Eliminar lección directamente desde el menú desplegable
const deleteLessonDirectly = async (lessonId, event) => {
  event.stopPropagation();
  activeLessonDropdownId.value = null;

  if (
    !confirm(
      "¿Estás seguro de eliminar esta lección? Se perderán sus retos asociados.",
    )
  )
    return;

  try {
    await pb.collection("lessons").delete(lessonId);
    await fetchModulesAndLessons();
    toast.success("Lección eliminada correctamente.", "Lección eliminada");
  } catch (error) {
    console.error("Error al eliminar la lección:", error);
    toast.error("No se pudo eliminar la lección.");
  }
};

const goToLessonDetail = (lessonId) => {
  router.push(`/studio/lesson/${lessonId}`);
};

const getZigzagStyle = (index) => {
  const pattern = [0, 45, 0, -45];
  const offset = pattern[index % 4];
  return {
    transform: `translateX(${offset}px)`,
  };
};
</script>

<template>
  <header
    class="w-full max-w-2xl mx-auto px-4 py-4 max-lg:py-0 border-gray-300 h-15 flex items-center max-lg:shrink-0 max-lg:w-full max-lg:bg-white"
  >
    <div
      class="flex items-center justify-center gap-2 overflow-x-auto no-scrollbar w-full py-1"
    >
      <button
        v-for="option in levelOptions"
        :value="option.value"
        :key="option.value"
        @click="selectedLevel = option.value"
        :class="[
          'px-4 py-1.5 rounded-2xl text-xs font-black border-2 transition-all shrink-0 cursor-pointer uppercase',
          selectedLevel === option.value
            ? 'bg-teal-500 text-white border-teal-600 shadow-sm scale-105'
            : 'bg-white text-slate-700 border-slate-300 hover:border-teal-400',
        ]"
      >
        <span class="max-lg:hidden inline">{{ option.label }}</span>
        <span class="max-lg:inline hidden">{{ option.value }}</span>
      </button>
    </div>
  </header>

  <main
    class="w-full mx-auto overflow-hidden overflow-y-auto max-w-2xl h-full max-lg:max-w-none"
  >
    <div class="w-full mx-auto p-4 space-y-6 bg-white min-h-screen pb-24">
      <!-- Lista Vertical de Módulos -->
      <div class="space-y-10">
        <div
          v-for="(mod, mIndex) in modules"
          :key="mod.id"
          :class="
            clsx(
              'p-5 rounded-3xl border-2 border-slate-200 bg-slate-50 relative shadow-sm',
              {
                'opacity-80': !mod.is_published,
              },
            )
          "
        >
          <!-- Encabezado del Módulo con Botón (+) Rápido y Dropdown de Opciones -->
          <div
            class="flex justify-between items-start mb-6 pb-3 border-b-2 border-slate-200 relative"
          >
            <div>
              <span
                class="text-xs font-black text-teal-600 uppercase tracking-wider"
              >
                Módulo {{ mod.position }}
              </span>
              <h2 class="font-black text-xl text-teal-950">
                <span v-if="mod.is_published">{{ mod.title }}</span>
                <span v-else class="text-gray-500"
                  >{{ mod.title }} (Borrador)</span
                >
              </h2>
              <p
                v-if="mod.description"
                class="text-xs font-bold text-slate-500 mt-0.5"
              >
                {{ mod.description }}
              </p>
            </div>

            <div class="flex items-center gap-2">
              <!-- Botón Pequeño Solo Icono (+) para agregar lección rápida -->
              <button
                @click="
                  openNewLessonSheet(
                    mod.id,
                    (lessonsByModule[mod.id] || []).length + 1,
                  )
                "
                class="w-9 h-9 rounded-xl bg-teal-100 text-teal-700 border-2 border-teal-300 hover:bg-teal-500 hover:text-white hover:border-teal-600 flex items-center justify-center transition-all cursor-pointer shadow-sm"
                title="Agregar lección"
              >
                <FontAwesomeIcon :icon="faPlus" class="text-sm font-black" />
              </button>

              <!-- Botón 3 Puntos (Dropdown Toggle) -->
              <div class="relative">
                <button
                  @click.stop="toggleDropdown(mod.id, $event)"
                  class="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  <FontAwesomeIcon :icon="faEllipsisVertical" class="text-lg" />
                </button>

                <!-- Menú Desplegable -->
                <div
                  v-if="activeDropdownId === mod.id"
                  class="absolute right-0 mt-2 w-48 bg-white border-2 border-slate-200 rounded-2xl shadow-xl z-30 py-2 space-y-1"
                >
                  <button
                    @click="openEditModuleSheet(mod, $event)"
                    class="w-full px-4 py-2 text-left text-xs font-black text-slate-700 hover:bg-teal-50 hover:text-teal-700 flex items-center gap-2 cursor-pointer"
                  >
                    <FontAwesomeIcon :icon="faPen" /> Editar Módulo
                  </button>

                  <button
                    v-if="mIndex > 0"
                    @click="moveModulePosition(mIndex, 'up', $event)"
                    class="w-full px-4 py-2 text-left text-xs font-black text-slate-700 hover:bg-teal-50 hover:text-teal-700 flex items-center gap-2 cursor-pointer"
                  >
                    <FontAwesomeIcon :icon="faArrowUp" /> Mover Arriba
                  </button>

                  <button
                    v-if="mIndex < modules.length - 1"
                    @click="moveModulePosition(mIndex, 'down', $event)"
                    class="w-full px-4 py-2 text-left text-xs font-black text-slate-700 hover:bg-teal-50 hover:text-teal-700 flex items-center gap-2 cursor-pointer"
                  >
                    <FontAwesomeIcon :icon="faArrowDown" /> Mover Abajo
                  </button>

                  <div class="border-t border-slate-100 my-1"></div>

                  <button
                    @click="deleteModule(mod.id, $event)"
                    class="w-full px-4 py-2 text-left text-xs font-black text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                  >
                    <FontAwesomeIcon :icon="faTrash" /> Eliminar Módulo
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Ruta en Zigzag de Lecciones con Inserción Intermedia y Dropdown al lado -->
          <div class="flex flex-col items-center gap-6 my-4 py-2">
            <template
              v-for="(lesson, lIndex) in lessonsByModule[mod.id] || []"
              :key="lesson.id"
            >
              <!-- Botón (+) Intermedio para insertar lección entre medio -->
              <div
                @click="openNewLessonSheet(mod.id, lesson.position)"
                class="group/add flex items-center justify-center cursor-pointer my-[-10px] "
                title="Insertar lección aquí"
              >
                <div
                  class="w-7 h-7 rounded-full bg-teal-100 border-2 border-dashed border-teal-400 text-teal-600 flex items-center justify-center shadow-xs group-hover/add:scale-125 group-hover/add:bg-teal-500 group-hover/add:text-white transition-all"
                >
                  <FontAwesomeIcon :icon="faPlus" class="text-xs" />
                </div>
              </div>

              <!-- Fila del Nodo + Dropdown fuera del group -->
              <div
                :style="getZigzagStyle(lIndex)"
                class="flex items-center gap-2 relative"
              >
                <div
                  @click="goToLessonDetail(lesson.id)"
                  class="group flex flex-col items-center cursor-pointer active:scale-95"
                >
                  <div
                    :class="
                      clsx(
                        'w-30 h-16 rounded-md border-b-4 text-white flex items-center justify-center shadow-md transition-colors relative',
                        {
                          'bg-red-400 border-red-700 group-hover:bg-red-600':
                            lesson.color === 'red',
                          'bg-blue-400 border-blue-700 group-hover:bg-blue-600':
                            lesson.color === 'blue',
                          'bg-teal-400 border-teal-700 group-hover:bg-teal-600':
                            lesson.color === 'green',
                          'bg-yellow-400 border-yellow-700 group-hover:bg-yellow-600':
                            lesson.color === 'yellow',
                          'bg-gray-400 border-gray-700 group-hover:bg-gray-600':
                            !lesson.color,
                          'bg-gray-400! opacity-50 border-gray-700! group-hover:bg-gray-600!':
                            !lesson.is_published,
                        },
                      )
                    "
                  >
                    <FontAwesomeIcon
                      v-if="lesson.is_published"
                      :icon="getIconComponent(lesson.icon)"
                      class="text-xl"
                    />
                    <FontAwesomeIcon v-else :icon="faPencil" class="text-xl" />

                    <span
                      class="absolute z-10 bottom-1 left-1 w-5 h-5 text-white text-lg font-black flex items-center justify-center"
                    >
                      {{ lesson.position }}
                    </span>
                  </div>
                  <span
                    class="text-xs font-black text-slate-700 mt-1 max-w-[200px] text-center truncate"
                  >
                    <span v-if="lesson.is_published">{{ lesson.title }}</span>
                    <span v-else class="text-gray-400"
                      >{{ lesson.title }} (Borrador)</span
                    >
                  </span>
                </div>

                <!-- Dropdown al lado del nodo de lección (fuera del group) -->
                <div class="relative self-start mt-1 z-20">
                  <button
                    type="button"
                    @click.stop="toggleLessonDropdown(lesson.id, $event)"
                    class="w-8 h-8 rounded-xl bg-white border-2 border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center shadow-xs cursor-pointer transition-colors"
                    title="Opciones de lección"
                  >
                    <FontAwesomeIcon
                      :icon="faEllipsisVertical"
                      class="text-sm"
                    />
                  </button>

                  <div
                    v-if="activeLessonDropdownId === lesson.id"
                    class="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-44 bg-white border-2 border-slate-200 rounded-2xl shadow-xl z-30 py-1.5 space-y-0.5"
                  >
                    <button
                      type="button"
                      @click="openEditLessonSheet(lesson, $event)"
                      class="w-full px-3.5 py-2 text-left text-xs font-black text-slate-700 hover:bg-teal-50 hover:text-teal-700 flex items-center gap-2 cursor-pointer"
                    >
                      <FontAwesomeIcon :icon="faPen" /> Editar Lección
                    </button>

                    <button
                      type="button"
                      @click="deleteLessonDirectly(lesson.id, $event)"
                      class="w-full px-3.5 py-2 text-left text-xs font-black text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                    >
                      <FontAwesomeIcon :icon="faTrash" /> Eliminar Lección
                    </button>
                  </div>
                </div>
              </div>
            </template>

            <!-- Placeholder final de Lección (+ Agregar Lección) -->
            <div
              @click="
                openNewLessonSheet(
                  mod.id,
                  (lessonsByModule[mod.id] || []).length + 1,
                )
              "
              class="flex flex-col items-center cursor-pointer active:scale-95 group mt-2"
            >
              <div
                class="w-16 h-16 rounded-full border-4 border-dashed border-teal-400/60 bg-teal-50/50 text-teal-600 flex items-center justify-center group-hover:border-teal-500 group-hover:bg-teal-100/50 transition-all"
              >
                <FontAwesomeIcon
                  :icon="faPlus"
                  class="text-2xl opacity-70 group-hover:opacity-100"
                />
              </div>
              <span
                class="text-xs font-black text-teal-600/70 group-hover:text-teal-700 mt-1"
              >
                + Lección
              </span>
            </div>
          </div>
        </div>

        <!-- Placeholder transparente de Módulo -->
        <div
          @click="openNewModuleSheet"
          class="p-6 rounded-3xl border-4 border-dashed border-slate-300/80 bg-slate-50/40 hover:bg-slate-100/60 hover:border-teal-500/60 cursor-pointer transition-all flex flex-col items-center justify-center gap-2 group text-center"
        >
          <div
            class="w-14 h-14 rounded-2xl bg-teal-100/60 text-teal-700 flex items-center justify-center border-2 border-teal-300/60 group-hover:scale-110 transition-transform"
          >
            <FontAwesomeIcon :icon="faPlus" class="text-2xl" />
          </div>
          <span
            class="font-black text-slate-500 group-hover:text-teal-900 transition-colors"
          >
            Agregar Nuevo Módulo en {{ selectedLevel.toUpperCase() }}
          </span>
        </div>
      </div>

      <!-- BottomSheet: Crear / Editar Módulo -->
      <BottomSheet
        v-model="isModuleSheetOpen"
        :title="editingModuleId ? 'Editar Módulo' : 'Nuevo Módulo'"
      >
        <form @submit.prevent="saveModule" class="space-y-4">
          <Input
            v-model="moduleForm.title"
            variant="studio"
            placeholder="Ej. Saludos y Presentaciones"
            required
          >
            Título del Módulo
          </Input>

          <div class="flex flex-col gap-2 w-full">
            <label class="font-black text-teal-900 text-sm">Descripción</label>
            <textarea
              v-model="moduleForm.description"
              rows="2"
              class="px-4 py-2 resize-none rounded-2xl w-full text-base font-bold border-2 border-slate-200 bg-gray-50 focus:border-teal-600 focus:outline-none transition-colors"
              placeholder="Breve resumen del contenido..."
            ></textarea>
          </div>

          <Input
            v-model="moduleForm.position"
            type="number"
            variant="studio"
            min="1"
            required
          >
            Orden de Posición
          </Input>

          <Switch v-model="moduleForm.is_published" variant="studio">
            ¿Publicar Módulo?
          </Switch>

          <div class="pt-4">
            <Button type="submit" variant="studio" class="w-full">
              {{ editingModuleId ? "Actualizar Módulo" : "Crear Módulo" }}
            </Button>
          </div>
        </form>
      </BottomSheet>

      <!-- BottomSheet: Crear / Editar Lección -->
      <BottomSheet
        v-model="isLessonSheetOpen"
        :title="editingLessonId ? 'Editar Lección' : 'Nueva Lección'"
      >
        <form @submit.prevent="saveLesson" class="space-y-4 flex-1">
          <Input
            v-model="lessonForm.title"
            variant="studio"
            placeholder="Ej. Señas de Buenos Días"
            required
          >
            Título de la Lección
          </Input>

          <!-- Selector de Icono con Modal -->
          <div class="flex flex-col gap-2 w-full">
            <label class="font-black text-teal-900 text-sm"
              >Icono de la Lección</label
            >
            <button
              type="button"
              @click="isIconModalOpen = true"
              class="px-4 py-3 rounded-2xl w-full border-2 border-slate-200 bg-gray-50 hover:border-teal-600 flex items-center justify-between cursor-pointer transition-colors"
            >
              <div class="flex items-center gap-3">
                <div
                  class="w-10 h-10 rounded-xl bg-teal-500 text-white flex items-center justify-center"
                >
                  <FontAwesomeIcon
                    :icon="getIconComponent(lessonForm.icon)"
                    class="text-lg"
                  />
                </div>
                <span class="font-bold text-sm text-slate-700">{{
                  lessonForm.icon
                }}</span>
              </div>
              <span
                class="text-xs font-black text-teal-700 bg-teal-100 px-3 py-1.5 rounded-xl"
                >Cambiar Icono</span
              >
            </button>
          </div>

          <Select
            v-model="lessonForm.color"
            :options="colorOptions"
            variant="studio"
            required
          >
            Color de la Lección
          </Select>

          <div class="grid grid-cols-2 gap-3">
            <Input
              v-model="lessonForm.xp_reward"
              type="number"
              variant="studio"
              min="0"
              required
            >
              <FontAwesomeIcon :icon="faStar" class="text-amber-500 mr-1" /> XP
              Recompensa
            </Input>

            <Input
              v-model="lessonForm.gems_reward"
              type="number"
              variant="studio"
              min="0"
              required
            >
              <FontAwesomeIcon :icon="faGem" class="text-cyan-500 mr-1" /> Gemas
            </Input>
          </div>

          <Input
            v-model="lessonForm.estimated_duration"
            type="number"
            variant="studio"
            min="1"
            required
          >
            <FontAwesomeIcon :icon="faClock" class="text-teal-600 mr-1" />
            Duración (Minutos)
          </Input>

          <Input
            v-model="lessonForm.position"
            type="number"
            variant="studio"
            min="1"
            required
          >
            Orden dentro del Módulo
          </Input>

          <Switch v-model="lessonForm.is_published" variant="studio">
            ¿Publicar Lección?
          </Switch>

          <div class="pt-4">
            <Button type="submit" variant="studio" class="w-full">
              {{ editingLessonId ? "Guardar Cambios" : "Crear Lección" }}
            </Button>
          </div>
        </form>
      </BottomSheet>

      <!-- Modal Interno: Selección de Icono -->
      <Modal v-model="isIconModalOpen" title="Seleccionar Icono">
        <div class="grid grid-cols-3 gap-3 py-2">
          <div
            v-for="item in availableIcons"
            :key="item.name"
            @click="selectIcon(item.name)"
            :class="[
              'p-4 rounded-2xl border-2 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all',
              lessonForm.icon === item.name
                ? 'border-teal-600 bg-teal-50 text-teal-800 scale-105 shadow-sm'
                : 'border-slate-200 bg-gray-50 text-slate-600 hover:border-teal-300 hover:bg-slate-100',
            ]"
          >
            <div
              class="w-12 h-12 rounded-xl bg-teal-500 text-white flex items-center justify-center text-xl"
            >
              <FontAwesomeIcon :icon="item.icon" />
            </div>
            <span class="text-xs font-black">{{ item.label }}</span>
          </div>
        </div>
      </Modal>
    </div>
  </main>
</template>