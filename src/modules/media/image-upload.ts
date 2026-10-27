import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface.js';

import { MAX_IMAGE_BYTES } from './media.service.js';

/** One file in memory, refused by multer above 5 MB (413) before it is ever buffered whole. */
export const imageUpload: MulterOptions = {
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 10, fieldSize: 10_000 },
};
