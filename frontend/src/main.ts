import { createPinia } from "pinia";
import { createApp } from "vue";

import App from "./App.vue";
import "./assets/main.css";
import { router } from "./router";
import { useSettingsStore } from "./stores/settings";

const app = createApp(App).use(createPinia()).use(router);

// Reading the settings is what applies the stored theme: the store puts it on the document
// as soon as it exists. Doing it before mounting means the page never flashes the wrong one.
useSettingsStore();

app.mount("#app");
