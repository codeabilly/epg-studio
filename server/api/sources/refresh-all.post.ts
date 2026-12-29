import { getHeader } from 'h3';
import {
  extractWebhookToken,
  refreshAllSourcesForUser,
  resolveUserIdFromWebhookToken,
} from '../../utils/sourceRefresh';

function hasMatchingOriginOrHeader(event: Parameters<typeof getHeader>[0]): boolean {
  const requestedWith = getHeader(event, 'x-requested-with')?.trim();
  if (requestedWith) return true;

  const origin = getHeader(event, 'origin')?.trim();
  if (!origin) return false;

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }

  const forwardedHost = getHeader(event, 'x-forwarded-host')?.split(',')[0]?.trim().toLowerCase();
  const host = getHeader(event, 'host')?.trim().toLowerCase();

  return Boolean(
    (forwardedHost && originHost === forwardedHost) ||
      (host && originHost === host),
  );
}

export default defineEventHandler(async (event) => {
  const rawToken = extractWebhookToken(event);
  let targetUserId: string | null = null;
  let authMethod: 'webhook' | 'session';

  if (rawToken !== null) {
    targetUserId = resolveUserIdFromWebhookToken(rawToken);
    if (!targetUserId) {
      setResponseStatus(event, 401);
      return { error: 'Invalid or revoked webhook token.' };
    }
    authMethod = 'webhook';
  } else {
    const authHeader = getHeader(event, 'authorization')?.trim();
    const webhookHeader = getHeader(event, 'x-webhook-token');
    if (authHeader || webhookHeader !== undefined) {
      setResponseStatus(event, 401);
      return { error: 'Invalid webhook token header. Use Authorization: Bearer <token> or X-Webhook-Token.' };
    }

    const session = await getUserSession(event);
    if (!session?.user?.id) {
      setResponseStatus(event, 401);
      return { error: 'Valid webhook token or authenticated session required.' };
    }

    if (!hasMatchingOriginOrHeader(event)) {
      setResponseStatus(event, 403);
      return { error: 'Cross-origin session request rejected.' };
    }

    targetUserId = session.user.id;
    authMethod = 'session';
  }

  const result = await refreshAllSourcesForUser(targetUserId);
  if (result.alreadyRunning) {
    setResponseStatus(event, 409);
    return { error: 'A source refresh is already in progress for this user.' };
  }

  return {
    ok: result.summary.failedCount === 0,
    authMethod,
    ...result.summary,
  };
});
