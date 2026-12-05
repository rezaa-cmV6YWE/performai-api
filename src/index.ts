import { app } from '@/app';
import { photoLinkKey } from '@/lib/games/maimai/photo-link';
import { logger } from '@/lib/shared/logger';

// Fail at startup on a missing/short PHOTO_URL_SECRET, not on the first album request.
photoLinkKey();

const port = Number(process.env.PORT) || 3000;

app.listen(port);

logger.info(`performai is running at http://${app.server?.hostname}:${app.server?.port}`);
