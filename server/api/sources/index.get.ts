import { desc, eq } from 'drizzle-orm';
import { db } from '../../db';
import { sources as sourcesTable } from '../../schema';

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);

  const sources = db
    .select()
    .from(sourcesTable)
    .where(eq(sourcesTable.user_id, user.id))
    .orderBy(desc(sourcesTable.created_at), desc(sourcesTable.id))
    .all();

  return { sources };
});
