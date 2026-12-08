import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router';
import { initThemeFromStorage, usePrefsStore } from './stores/prefs';
import './style.css';

initThemeFromStorage();

const app = createApp(App);
const pinia = createPinia();
app.use(pinia);
usePrefsStore(pinia);
app.use(router);
app.mount('#app');
