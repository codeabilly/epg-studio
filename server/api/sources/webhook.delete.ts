import { eq } from 'drizzle-orm';
import { db } from '../../db';
import { webhookTokens as webhookTokensTable } from '../../schema';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);

  const deleted = db
    .delete(webhookTokensTable)
    .where(eq(webhookTokensTable.user_id, user.id))
    .returning({ user_id: webhookTokensTable.user_id })
    .all();

  return { revoked: deleted.length > 0 };
});
