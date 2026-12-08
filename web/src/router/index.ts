import { createRouter, createWebHistory } from 'vue-router';
import { setUnauthorizedHandler } from '@/api/client';
import AppLayout from '@/layouts/AppLayout.vue';
import { useAuthStore } from '@/stores/auth';
import { useTagsStore } from '@/stores/tags';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      meta: { public: true },
    },
    {
      path: '/',
      component: AppLayout,
      children: [
        {
          path: '',
          name: 'accounts-all',
          component: () => import('@/views/AccountsView.vue'),
          meta: { mode: 'all' },
        },
        {
          path: 'untagged',
          name: 'accounts-untagged',
          component: () => import('@/views/AccountsView.vue'),
          meta: { mode: 'untagged' },
        },
        {
          path: 'tags/:slug',
          name: 'tag-view',
          component: () => import('@/views/AccountsView.vue'),
          meta: { mode: 'tag' },
        },
        {
          path: 'trash',
          name: 'trash',
          component: () => import('@/views/TrashView.vue'),
        },
        {
          path: 'backups',
          name: 'backups',
          component: () => import('@/views/BackupsView.vue'),
        },
        {
          path: 'settings',
          name: 'settings',
          component: () => import('@/views/SettingsView.vue'),
        },
      ],
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
});

let redirectBound = false;

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  if (!redirectBound) {
    redirectBound = true;
    setUnauthorizedHandler(() => {
      auth.clear();
      useTagsStore().reset();
      if (router.currentRoute.value.name !== 'login') {
        router.replace({ name: 'login', query: { redirect: router.currentRoute.value.fullPath } });
      }
    });
  }

  const isAuthed = await auth.fetchMe();
  if (to.meta.public) {
    return isAuthed ? { path: '/' } : true;
  }

  if (!isAuthed) {
    return { name: 'login', query: { redirect: to.fullPath } };
  }

  return true;
});
