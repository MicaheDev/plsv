<script setup>
import { ref, onMounted } from "vue";
import Button from "@/components/Button.vue";
import Input from "@/components/Input.vue";
import BottomSheet from "@/components/BottomSheet.vue";
import pb from "@/services/pb";
import { useToast } from "@/stores/toast";
import {
  faPlus,
  faPen,
  faTrash,
  faCopy,
  faIdCard,
  faCheck,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";

// Estados
const students = ref([]);
const { toast } = useToast();
const isLoading = ref(false);
const errorMessage = ref("");
const isModalOpen = ref(false);
const editingStudentId = ref(null);
const copied = ref(false);

// Limpia la cédula dejando solo dígitos (ej: "V-12.345.678" -> "12345678")
const sanitizeCedula = (val = "") => String(val).replace(/\D/g, "").trim();

// Formulario reactivo exclusivo para Estudiantes (Trainee)
const form = ref({
  fullName: "",
  document_id: "",
  role: "TRAINEE",
  must_change_password: true,
});

const copyCredentials = async () => {
  const cedulaClean = sanitizeCedula(form.value.document_id);
  if (!cedulaClean) return;

  try {
    await navigator.clipboard.writeText(cedulaClean);
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 2000);
  } catch (err) {
    console.error("No se pudo copiar al portapapeles:", err);
  }
};

// Cargar lista de aprendices/estudiantes
const fetchStudents = async () => {
  try {
    isLoading.value = true;
    const records = await pb.collection("users").getFullList({
      filter: 'role = "TRAINEE"',
      sort: "-created",
    });
    students.value = records;
  } catch (error) {
    console.error("Error al cargar estudiantes:", error);
    errorMessage.value = "No se pudieron cargar los estudiantes.";
  } finally {
    isLoading.value = false;
  }
};

// Función para generar y descargar el CSV con las credenciales
const downloadCredentialsCSV = (fullName, cedula) => {
  const headers = [
    "Nombre Completo",
    "Cédula / Usuario Inicial",
    "Contraseña Inicial",
    "Fecha de Creación",
  ];
  const dateStr = new Date().toLocaleDateString("es-VE");
  const row = [
    `"${fullName.replace(/"/g, '""')}"`,
    `"${cedula}"`,
    `"${cedula}"`,
    `"${dateStr}"`,
  ];

  const csvContent = "\uFEFF" + headers.join(",") + "\n" + row.join(",");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", `credenciales_${cedula}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

onMounted(() => {
  fetchStudents();
});

const handleCedulaInput = (val) => {
  form.value.document_id = sanitizeCedula(val);
};

// Abrir modal para Crear Estudiante
const openCreateModal = () => {
  editingStudentId.value = null;
  copied.value = false;
  form.value = {
    fullName: "",
    document_id: "",
    role: "TRAINEE",
    must_change_password: true,
  };
  errorMessage.value = "";
  isModalOpen.value = true;
};

// Abrir modal para Editar Estudiante
const openEditModal = (student) => {
  editingStudentId.value = student.id;
  copied.value = false;
  form.value = {
    fullName: student.fullName || "",
    document_id: sanitizeCedula(student.document_id || student.username || ""),
    role: "TRAINEE",
    must_change_password: student.must_change_password ?? false,
  };
  errorMessage.value = "";
  isModalOpen.value = true;
};

// Guardar (Crear o Actualizar)
const handleSaveStudent = async () => {
  isLoading.value = true;
  errorMessage.value = "";

  const fullName = form.value.fullName.trim();
  const documentId = sanitizeCedula(form.value.document_id);

  if (fullName.length < 3) {
    errorMessage.value = "Ingresa el nombre completo del aprendiz.";
    isLoading.value = false;
    return;
  }

  if (documentId.length < 6) {
    errorMessage.value =
      "Ingresa una cédula válida (mínimo 6 dígitos numéricos).";
    isLoading.value = false;
    return;
  }

  try {
    const isEditing = Boolean(editingStudentId.value);
    if (isEditing) {
      // Actualiza nombre y cédula sin sobrescribir el username elegido por el aprendiz
      await pb.collection("users").update(editingStudentId.value, {
        fullName,
        document_id: documentId,
        role: "TRAINEE",
        must_change_password: form.value.must_change_password,
      });
    } else {
      // Crea el aprendiz con document_id, username y password iguales a la cédula
      await pb.collection("users").create({
        fullName,
        document_id: documentId,
        username: documentId,
        email: `v${documentId}@aprendiz.local`,
        password: documentId,
        passwordConfirm: documentId,
        role: "TRAINEE",
        must_change_password: true,
        emailVisibility: false,
      });

      downloadCredentialsCSV(fullName, documentId);
    }

    isModalOpen.value = false;
    await fetchStudents();
    toast.success(
      isEditing
        ? "Datos del aprendiz actualizados."
        : "Aprendiz registrado correctamente.",
      isEditing ? "Aprendiz actualizado" : "Aprendiz creado",
    );
  } catch (error) {
    console.error("Error al guardar estudiante:", error);
    const fieldErrors = error?.response?.data || error?.data || {};

    if (
      fieldErrors.document_id?.code === "validation_not_unique" ||
      fieldErrors.username?.code === "validation_not_unique" ||
      fieldErrors.email?.code === "validation_not_unique"
    ) {
      errorMessage.value = `Ya existe un aprendiz registrado con la cédula "${documentId}".`;
    } else if (fieldErrors.password) {
      errorMessage.value =
        "La cédula no cumple con la longitud mínima de contraseña configurada en PocketBase.";
    } else {
      errorMessage.value = error?.message || "Error al procesar la operación.";
    }
    toast.error(errorMessage.value);
  } finally {
    isLoading.value = false;
  }
};

// Eliminar estudiante
const handleDeleteStudent = async (id) => {
  if (!confirm("¿Estás seguro de eliminar este estudiante del sistema?"))
    return;
  try {
    await pb.collection("users").delete(id);
    await fetchStudents();
    toast.success("Aprendiz eliminado del sistema.", "Aprendiz eliminado");
  } catch (error) {
    console.error("Error al eliminar:", error);
    toast.error("No se pudo eliminar el estudiante.");
  }
};

function getRole(role_name) {
  switch (role_name) {
    case "TRAINEE":
      return "APRENDIZ";
    case "ADMIN":
      return "ADMINISTRADOR";
    case "TEACHER":
      return "DOCENTE";
    default:
      return "INVITADO";
  }
}
</script>

<template>
  <!-- Header del Panel -->
  <header
    class="w-full border-b-2 max-w-2xl mx-auto flex justify-between px-4 py-4 max-lg:py-0 border-gray-300 h-15 flex items-center max-lg:shrink-0 max-lg:w-full max-lg:bg-white"
  >
    <div class="flex items-center gap-3">
      <div>
        <span
          class="text-[10px] font-black text-teal-600 uppercase tracking-wider"
          >Administrar</span
        >
        <h1
          class="font-black text-sm text-teal-950 truncate max-w-[200px] sm:max-w-md"
        >
          Aprendices del Sistema
        </h1>
      </div>
    </div>
  </header>

  <!-- Lista de Estudiantes -->
  <div
    class="w-full flex px-4 gap-4 pt-4 flex-col overflow-y-auto max-w-2xl mx-auto h-full pb-24"
  >
    <div class="flex py-2 items-center justify-between">
      <h2 class="font-black text-teal-950">Lista de Aprendices</h2>
      <Button @click="openCreateModal" variant="studio">
        <FontAwesomeIcon :icon="faPlus" />
      </Button>
    </div>

    <div
      v-for="student in students"
      :key="student.id"
      class="p-4 rounded-2xl border-2 border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm hover:border-teal-500 transition-colors"
    >
      <div class="space-y-1.5 min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-1.5">
          <h3 class="font-black text-teal-950 text-base truncate max-w-full">
            {{ student.fullName || "Sin nombre" }}
          </h3>
          <span
            class="text-[10px] font-black px-2.5 py-0.5 rounded-full border-2 bg-slate-200 text-slate-700 border-slate-300 shrink-0"
          >
            {{ getRole(student.role) }}
          </span>
          <span
            v-if="student.must_change_password"
            class="text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full shrink-0"
            title="Debe cambiar usuario y contraseña en su primer inicio de sesión"
          >
            Pendiente Primer Ingreso
          </span>
        </div>

        <div
          class="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 text-xs font-bold text-slate-500"
        >
          <span class="truncate">
            Cédula:
            <span class="text-teal-700 font-black">{{
              student.document_id || "Sin cédula"
            }}</span>
          </span>
          <span class="hidden sm:inline text-slate-300">|</span>
          <span class="truncate">
            Usuario:
            <span class="text-slate-700 font-black"
              >@{{ student.username }}</span
            >
          </span>
        </div>
      </div>

      <!-- Acciones -->
      <div
        class="flex items-center justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200/80 shrink-0"
      >
        <button
          @click="openEditModal(student)"
          class="flex-1 sm:flex-initial h-9 px-3 sm:px-0 sm:w-9 rounded-xl bg-white border-2 border-slate-200 text-slate-600 hover:border-teal-500 hover:text-teal-700 flex items-center justify-center gap-1.5 text-xs font-black transition-all cursor-pointer active:scale-95"
          title="Editar aprendiz"
        >
          <FontAwesomeIcon :icon="faPen" />
          <span class="sm:hidden">Editar</span>
        </button>
        <button
          @click="handleDeleteStudent(student.id)"
          class="flex-1 sm:flex-initial h-9 px-3 sm:px-0 sm:w-9 rounded-xl bg-white border-2 border-slate-200 text-red-500 hover:border-red-500 hover:bg-red-50 flex items-center justify-center gap-1.5 text-xs font-black transition-all cursor-pointer active:scale-95"
          title="Eliminar aprendiz"
        >
          <FontAwesomeIcon :icon="faTrash" />
          <span class="sm:hidden">Eliminar</span>
        </button>
      </div>
    </div>

    <div
      v-if="students.length === 0 && !isLoading"
      class="text-center py-12 text-slate-400 font-bold"
    >
      No hay estudiantes registrados en el sistema.
    </div>
  </div>

  <!-- BottomSheet para Registrar / Editar Estudiante -->
  <BottomSheet
    v-model="isModalOpen"
    :title="editingStudentId ? 'Editar Aprendiz' : 'Añadir Nuevo Aprendiz'"
  >
    <form @submit.prevent="handleSaveStudent" class="space-y-4">
      <Input
        type="text"
        v-model="form.fullName"
        minlength="3"
        required
        variant="studio"
        placeholder="Jose Perez"
      >
        Nombre completo
      </Input>

      <Input
        type="text"
        inputmode="numeric"
        :model-value="form.document_id"
        @update:model-value="handleCedulaInput"
        minlength="6"
        required
        variant="studio"
        placeholder="12345678"
        autocomplete="off"
      >
        Cédula de identidad
      </Input>

      <!-- Vista previa de credenciales -->
      <div
        v-if="!editingStudentId"
        class="p-4 rounded-2xl bg-teal-50/70 border-2 border-teal-200 flex items-center justify-between gap-3"
      >
        <div class="flex items-center gap-2.5 min-w-0">
          <div
            class="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0"
          >
            <FontAwesomeIcon :icon="faIdCard" class="text-sm" />
          </div>
          <div class="min-w-0">
            <p class="text-xs font-black text-teal-950 truncate">
              Usuario y clave inicial: {{ form.document_id || "—" }}
            </p>
            <p class="text-[11px] font-bold text-slate-500 truncate">
              Al entrar por primera vez cambiará su usuario y contraseña
            </p>
          </div>
        </div>

        <button
          type="button"
          :disabled="!form.document_id"
          @click="copyCredentials"
          :class="[
            'px-3.5 py-2 rounded-xl text-xs font-black border-2 flex items-center gap-1.5 shrink-0 transition-all cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed',
            copied
              ? 'bg-emerald-500 text-white border-emerald-600'
              : 'bg-white text-teal-800 border-teal-300 hover:border-teal-600',
          ]"
        >
          <FontAwesomeIcon :icon="copied ? faCheck : faCopy" />
          <span>{{ copied ? "Copiado" : "Copiar" }}</span>
        </button>
      </div>

      <div
        v-if="errorMessage"
        class="bg-red-100 border border-red-400 text-red-700 px-4 py-2 rounded-xl text-sm font-bold"
      >
        {{ errorMessage }}
      </div>

      <div class="pt-2">
        <Button
          type="submit"
          variant="studio"
          class="w-full"
          :disabled="isLoading"
        >
          {{
            isLoading
              ? "Guardando..."
              : editingStudentId
                ? "Actualizar Aprendiz"
                : "Crear Aprendiz"
          }}
        </Button>
      </div>
    </form>
  </BottomSheet>
</template>
