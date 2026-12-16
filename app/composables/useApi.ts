import { createApi } from '~/utils/api';

export function useApi() {
  const requestFetch = useRequestFetch();
  return createApi(requestFetch as typeof $fetch);
}
