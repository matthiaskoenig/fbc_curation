import { createRouter, createWebHashHistory, type RouteRecordRaw } from "vue-router";

import HomePage from "./pages/HomePage.vue";
import RunPage from "./pages/RunPage.vue";

// Hash history, because a static host answers a deep link to a history-mode route with its
// own 404, and the usual remedy of copying index.html to 404.html then resolves the relative
// asset paths against the wrong directory under a subpath. The ?url= and ?example= parameters
// sit before the hash, so a shared link to a model keeps working.
const routes: RouteRecordRaw[] = [
  { path: "/", name: "home", component: HomePage },
  { path: "/run", name: "run", component: RunPage },
  { path: "/:pathMatch(.*)*", redirect: { name: "home", params: {} } },
];

export const router = createRouter({
  history: createWebHashHistory(),
  routes,
});
