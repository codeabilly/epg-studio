export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function useHydrated() {
  const hydrated = ref(false);
  onMounted(() => {
    hydrated.value = true;
  });
  return hydrated;
}

export function formatTimestamp(iso: string | null, useLocal = false): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;

  if (!useLocal) {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
      timeZoneName: 'short',
    }).format(d);
  }

  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatProgrammeTimeRange(
  startIso: string | null,
  stopIso: string | null,
  fallbackStart: string,
  fallbackStop: string,
  useLocal = false,
): string {
  if (startIso && stopIso) {
    const s = new Date(startIso);
    const e = new Date(stopIso);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())) {
      if (!useLocal) {
        const day = new Intl.DateTimeFormat('en-US', {
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        }).format(s);
        const st = new Intl.DateTimeFormat('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'UTC',
        }).format(s);
        const et = new Intl.DateTimeFormat('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'UTC',
        }).format(e);
        return `${day} · ${st} – ${et} UTC`;
      }

      const day = s.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const st = s.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      const et = e.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      return `${day} · ${st} – ${et}`;
    }
  }
  return `${fallbackStart} – ${fallbackStop}`;
}
