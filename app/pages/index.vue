<script setup lang="ts">
definePageMeta({ layout: false });

const { loggedIn, fetchSession } = useUserSession();
if (!loggedIn.value) {
  const headers = import.meta.server ? useRequestHeaders(['cookie']) : undefined;
  await fetchSession({ headers });
}

await navigateTo(loggedIn.value ? '/sources' : '/login', { replace: true, redirectCode: 302 });
</script>

<template>
  <div class="p-8 text-sm text-slate-500 dark:text-slate-400">Redirecting to Sources...</div>
</template>
