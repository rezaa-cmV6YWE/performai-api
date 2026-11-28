import { Elysia } from 'elysia';

import { chunithmModule } from '@/modules/chunithm';
import { maimaiModule } from '@/modules/maimai';
import { errorHandler } from '@/plugins/error-handler';
import { openapiPlugin } from '@/plugins/openapi';
import { requestLogger } from '@/plugins/request-logger';

export const app = new Elysia()
  .use(errorHandler)
  .use(requestLogger)
  .use(openapiPlugin)
  .use(maimaiModule)
  .use(chunithmModule);
