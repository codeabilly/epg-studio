import zlib from 'zlib';
import { eq } from 'drizzle-orm';
import { db } from '../../../db';
import { user as userTable } from '../../../schema';
import {
  buildExportForProject,
  parseEpgFeedFilename,
  parseQueryChannelIds,
  slugifyFilename,
} from '../../../utils/epg';

const USERNAME_PATTERN = /^[a-zA-Z0-9_.]{3,30}$/;

export default defineEventHandler((event) => {
  const rawUsername = getRouterParam(event, 'username')?.trim();
  const rawFile = getRouterParam(event, 'file')?.trim();

  if (!rawUsername || !USERNAME_PATTERN.test(rawUsername)) {
    setResponseStatus(event, 404);
    return { error: 'EPG feed not found.' };
  }

  const parsed = parseEpgFeedFilename(rawFile);
  if (!parsed) {
    setResponseStatus(event, 404);
    return { error: 'EPG route must end with .xml or .xml.gz.' };
  }

  const normalizedUsername = rawUsername.toLowerCase();
  const owner = db
    .select({ id: userTable.id, username: userTable.username })
    .from(userTable)
    .where(eq(userTable.username, normalizedUsername))
    .get();

  if (!owner) {
    setResponseStatus(event, 404);
    return { error: 'EPG feed not found.' };
  }

  try {
    const query = getQuery(event);
    const ids = parseQueryChannelIds(query.channelIds);
    const { project, xml } = buildExportForProject(parsed.slug, ids, owner.id, true);
    const baseFilename = project.slug || slugifyFilename(project.name);

    setHeader(event, 'X-Content-Type-Options', 'nosniff');

    if (parsed.format === 'gz') {
      const gzipped = zlib.gzipSync(xml);
      setHeader(event, 'Content-Type', 'application/gzip');
      setHeader(event, 'Content-Disposition', `attachment; filename="${baseFilename}.xml.gz"`);
      return gzipped;
    }

    setHeader(event, 'Content-Type', 'application/xml; charset=utf-8');
    return xml;
  } catch (err) {
    setResponseStatus(event, 404);
    return { error: err instanceof Error ? err.message : 'EPG feed not found.' };
  }
});
