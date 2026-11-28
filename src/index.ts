import { app } from '@/app';
import { logger } from '@/lib/shared/logger';

const port = Number(process.env.PORT) || 3000;

app.listen(port);

logger.info(`performai is running at http://${app.server?.hostname}:${app.server?.port}`);
