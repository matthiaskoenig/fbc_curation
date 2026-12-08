import { createPinia } from "pinia";
import { createApp } from "vue";

import App from "./App.vue";
import "./assets/main.css";
import { router } from "./router";
import { applyTheme } from "./theme";

applyTheme("system");

createApp(App).use(createPinia()).use(router).mount("#app");
