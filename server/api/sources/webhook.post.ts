import { db } from '../../db';
import { webhookTokens as webhookTokensTable } from '../../schema';
import { generateWebhookToken, WEBHOOK_REFRESH_PATH } from '../../utils/sourceRefresh';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);

  const { token, tokenHash, tokenPrefix } = generateWebhookToken();
  const now = new Date().toISOString();

  db.insert(webhookTokensTable)
    .values({
      user_id: user.id,
      token_hash: tokenHash,
      token_prefix: tokenPrefix,
      created_at: now,
      last_used_at: null,
    })
    .onConflictDoUpdate({
      target: webhookTokensTable.user_id,
      set: {
        token_hash: tokenHash,
        token_prefix: tokenPrefix,
        created_at: now,
        last_used_at: null,
      },
    })
    .run();

  return {
    configured: true,
    endpointPath: WEBHOOK_REFRESH_PATH,
    token,
    tokenPrefix,
    createdAt: now,
    lastUsedAt: null,
  };
});
