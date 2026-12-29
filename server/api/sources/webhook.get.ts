import { eq } from 'drizzle-orm';
import { db } from '../../db';
import { webhookTokens as webhookTokensTable } from '../../schema';
import { WEBHOOK_REFRESH_PATH } from '../../utils/sourceRefresh';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);

  const row = db
    .select({
      token_prefix: webhookTokensTable.token_prefix,
      created_at: webhookTokensTable.created_at,
      last_used_at: webhookTokensTable.last_used_at,
    })
    .from(webhookTokensTable)
    .where(eq(webhookTokensTable.user_id, user.id))
    .get();

  if (!row) {
    return {
      configured: false,
      endpointPath: WEBHOOK_REFRESH_PATH,
      tokenPrefix: null,
      createdAt: null,
      lastUsedAt: null,
    };
  }

  return {
    configured: true,
    endpointPath: WEBHOOK_REFRESH_PATH,
    tokenPrefix: row.token_prefix,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  };
});
