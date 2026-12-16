<script setup lang="ts">
import { AlertCircle, AtSign, Database, Loader2, Lock, Mail, Moon, Sun, User } from 'lucide-vue-next';

definePageMeta({
  layout: false,
  auth: {
    only: 'guest',
    redirectTo: '/sources',
  },
});

const route = useRoute();
const { setTheme } = useTheme();
const { fetchSession } = useUserSession();
const signInEmail = useSignIn('email');
const signInUsername = useSignIn('username');
const signUpEmail = useSignUp('email');

const mode = ref<'signin' | 'signup'>('signin');
const identifier = ref('');
const name = ref('');
const username = ref('');
const email = ref('');
const password = ref('');
const localError = ref<string | null>(null);

useHead(() => ({
  title: mode.value === 'signin' ? 'Sign In — EPG Studio' : 'Create Account — EPG Studio',
}));

const submitting = computed(
  () =>
    signInEmail.status.value === 'pending' ||
    signInUsername.status.value === 'pending' ||
    signUpEmail.status.value === 'pending',
);

const displayError = computed(
  () =>
    localError.value ||
    (mode.value === 'signin'
      ? signInEmail.error.value?.message || signInUsername.error.value?.message
      : signUpEmail.error.value?.message) ||
    null,
);

function switchMode(next: 'signin' | 'signup') {
  mode.value = next;
  localError.value = null;
}

function getSafeRedirectTarget(): string {
  const raw = route.query.redirect;
  if (typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  return '/sources';
}

async function handleSubmit() {
  localError.value = null;

  if (mode.value === 'signup') {
    const trimmedName = name.value.trim();
    const trimmedUsername = username.value.trim();
    const trimmedEmail = email.value.trim();

    if (!trimmedName || !trimmedUsername || !trimmedEmail || !password.value) {
      localError.value = 'Please fill in your name, username, email, and password.';
      return;
    }
    if (trimmedUsername.length < 3 || trimmedUsername.length > 30) {
      localError.value = 'Username must be between 3 and 30 characters.';
      return;
    }
    if (!/^[a-zA-Z0-9_.]+$/.test(trimmedUsername)) {
      localError.value = 'Username may only contain letters, numbers, underscores, and dots.';
      return;
    }
    if (password.value.length < 8) {
      localError.value = 'Password must be at least 8 characters.';
      return;
    }

    await signUpEmail.execute({
      name: trimmedName,
      username: trimmedUsername,
      displayUsername: trimmedUsername,
      email: trimmedEmail,
      password: password.value,
    });
    if (signUpEmail.status.value === 'success') {
      await fetchSession({ force: true });
      await navigateTo(getSafeRedirectTarget(), { replace: true });
    }
    return;
  }

  const trimmedIdentifier = identifier.value.trim();
  if (!trimmedIdentifier || !password.value) {
    localError.value = 'Please enter your email or username and password.';
    return;
  }

  if (trimmedIdentifier.includes('@')) {
    await signInEmail.execute({
      email: trimmedIdentifier,
      password: password.value,
    });
    if (signInEmail.status.value === 'success') {
      await fetchSession({ force: true });
      await navigateTo(getSafeRedirectTarget(), { replace: true });
    }
  } else {
    await signInUsername.execute({
      username: trimmedIdentifier,
      password: password.value,
    });
    if (signInUsername.status.value === 'success') {
      await fetchSession({ force: true });
      await navigateTo(getSafeRedirectTarget(), { replace: true });
    }
  }
}
</script>

<template>
  <div class="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
    <!-- Top Bar -->
    <header class="h-14 px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between">
      <div class="flex items-center gap-2.5">
        <Database class="w-4 h-4 text-blue-600 dark:text-blue-400" />
        <span class="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">EPG Studio</span>
      </div>

      <div
        class="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md"
        role="group"
        aria-label="Color theme"
      >
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors bg-white text-slate-900 shadow-xs dark:bg-transparent dark:text-slate-400 dark:shadow-none dark:hover:text-slate-200"
          @click="setTheme('light')"
        >
          <Sun class="w-3.5 h-3.5" />
          <span>Light</span>
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors text-slate-600 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-100 dark:shadow-xs"
          @click="setTheme('dark')"
        >
          <Moon class="w-3.5 h-3.5" />
          <span>Dark</span>
        </button>
      </div>
    </header>

    <!-- Centered Auth Card -->
    <main class="flex-1 flex items-center justify-center p-4 sm:p-6">
      <div class="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-sm overflow-hidden">
        <div class="p-6 border-b border-slate-200 dark:border-slate-800">
          <h1 class="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {{ mode === 'signin' ? 'Sign in to your workspace' : 'Create your EPG Studio account' }}
          </h1>
          <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Sources, channel explorer feeds, presets, and exports are private to their author.
          </p>

          <!-- Mode Tabs -->
          <div class="mt-4 grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
            <button
              type="button"
              class="py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap"
              :class="
                mode === 'signin'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              "
              @click="switchMode('signin')"
            >
              Sign In
            </button>
            <button
              type="button"
              class="py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap"
              :class="
                mode === 'signup'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              "
              @click="switchMode('signup')"
            >
              Create Account
            </button>
          </div>
        </div>

        <form class="p-6 space-y-4" @submit.prevent="handleSubmit">
          <template v-if="mode === 'signin'">
            <div>
              <label for="auth-identifier" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email or Username
              </label>
              <div class="relative">
                <AtSign class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-identifier"
                  v-model="identifier"
                  type="text"
                  required
                  autocomplete="username"
                  placeholder="you@example.com or alex.morgan"
                  class="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
                />
              </div>
            </div>
          </template>

          <template v-else>
            <div>
              <label for="auth-name" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name
              </label>
              <div class="relative">
                <User class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-name"
                  v-model="name"
                  type="text"
                  required
                  autocomplete="name"
                  placeholder="Alex Morgan"
                  class="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label for="auth-username" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Username
              </label>
              <div class="relative">
                <AtSign class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-username"
                  v-model="username"
                  type="text"
                  required
                  minlength="3"
                  maxlength="30"
                  pattern="[a-zA-Z0-9_.]+"
                  autocomplete="username"
                  placeholder="alex.morgan"
                  class="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
                />
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                3–30 characters: letters, numbers, underscores, or dots.
              </p>
            </div>

            <div>
              <label for="auth-email" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Email Address
              </label>
              <div class="relative">
                <Mail class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  v-model="email"
                  type="email"
                  required
                  autocomplete="email"
                  placeholder="you@example.com"
                  class="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
                />
              </div>
            </div>
          </template>

          <div>
            <label for="auth-password" class="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Password
            </label>
            <div class="relative">
              <Lock class="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-password"
                v-model="password"
                type="password"
                required
                :minlength="mode === 'signup' ? 8 : 1"
                :autocomplete="mode === 'signin' ? 'current-password' : 'new-password'"
                placeholder="••••••••"
                class="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 dark:focus:border-blue-500"
              />
            </div>
            <p v-if="mode === 'signup'" class="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Minimum 8 characters.
            </p>
          </div>

          <div
            v-if="displayError"
            class="flex items-start gap-2.5 p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 text-xs text-red-800 dark:text-red-200"
          >
            <AlertCircle class="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <span>{{ displayError }}</span>
          </div>

          <button
            type="submit"
            :disabled="submitting"
            class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors disabled:opacity-60"
          >
            <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
            <span>
              {{
                submitting
                  ? mode === 'signin'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'signin'
                    ? 'Sign In'
                    : 'Create Account'
              }}
            </span>
          </button>
        </form>
      </div>
    </main>
  </div>
</template>
