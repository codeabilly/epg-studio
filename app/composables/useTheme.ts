export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'epg-theme';

export function useTheme() {
  const theme = useState<ThemeMode>('epg-theme-mode', () => 'light');

  if (import.meta.client) {
    onMounted(() => {
      theme.value = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    });
  }

  function setTheme(next: ThemeMode) {
    theme.value = next;
    if (import.meta.client) {
      document.documentElement.classList.toggle('dark', next === 'dark');
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage write failures
      }
    }
  }

  function toggleTheme() {
    setTheme(theme.value === 'dark' ? 'light' : 'dark');
  }

  return {
    theme,
    setTheme,
    toggleTheme,
  };
}
