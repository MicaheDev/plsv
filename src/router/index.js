import { createRouter, createWebHistory } from "vue-router";
import { authGuard } from "./guards/authGuard";
import OnboardingLayout from "@/layouts/OnboardingLayout.vue";
import DashboardLayout from "@/layouts/DashboardLayout.vue";
import StudioLayout from "@/layouts/StudioLayout.vue";
import LessonLayout from "@/layouts/LessonLayout.vue";

const routes = [
  {
    path: "/",
    meta: { layout: OnboardingLayout },
    children: [
      {
        path: "/",
        name: "Home",
        component: () => import("@/views/HomeView.vue"),
      },

      {
        path: "/login",
        name: "Login",
        component: () => import("@/views/LoginView.vue"),
      },

      {
        path: "/activate-account",
        name: "ActivateAccount",
        component: () => import("@/views/ActivateAccountView.vue"),
      },
    ],
  },
  {
    path: "/",
    meta: { layout: DashboardLayout, requiresAuth: true },
    children: [
      {
        path: "/learning",
        name: "Learning",
        component: () => import("@/views/LearningView.vue"),
      },

      {
        path: "/dictionary",
        name: "Dictionary",
        component: () => import("@/views/DictionaryView.vue"),
      },
      {
        path: "/ranking",
        name: "Ranking",
        component: () => import("@/views/RankingView.vue"),
      },
      {
        path: "/store",
        name: "Store",
        component: () => import("@/views/StoreView.vue"),
      },
      {
        path: "/profile",
        name: "Profile",
        component: () => import("@/views/ProfileView.vue"),
      },
    ],
  },
  {
    path: "/",
    meta: { layout: LessonLayout, requiresAuth: true },
    children: [
      {
        path: "/learning/lesson/:id",
        name: "Lessson",
        component: () => import("@/views/LessonView.vue"),
      },
    ],
  },
  {
    path: "/",
    meta: { layout: StudioLayout, requiresAuth: true, requiresAdmin: true },
    children: [
      {
        path: "/studio/route",
        name: "Route",
        component: () => import("@/views/studio/RouteView.vue"),
      },
      {
        path: "/studio/signs",
        name: "SignsView",
        component: () => import("@/views/studio/SignsView.vue"),
      },
      {
        path: "/studio/signs/new",
        name: "SignCreateView",
        component: () => import("@/views/studio/SignCreateView.vue"),
      },
      {
        path: "/studio/phrases",
        name: "PhrasesView",
        component: () => import("@/views/studio/PhrasesView.vue"),
      },
      {
        path: "/studio/phrases/new",
        name: "PhraseOrchestratorView",
        component: () => import("@/views/studio/PhraseOrchestratorView.vue"),
      },
      {
        path: "/studio/dictionary",
        name: "DictionaryStudio",
        component: () => import("@/views/studio/DictionaryView.vue"),
      },
      {
        path: "/studio/lesson/:id",
        name: "LessonDetail",
        component: () => import("@/views/studio/LessonDetail.vue"),
      },
      {
        path: "/studio/trainees",
        name: "trainees",
        component: () => import("@/views/studio/TraineesView.vue"),
      },
    ],
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

// EL GUARDÍAN DE NAVEGACIÓN (beforeEach)
router.beforeEach(authGuard);
export default router;
