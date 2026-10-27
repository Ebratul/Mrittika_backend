import { z } from 'zod';

export const imageVariantsSchema = z.object({
  url: z
    .string()
    .meta({ example: 'http://localhost:9010/mrittika-media/products/0196…/0196…/800.webp' }),
  variants: z.array(z.object({ width: z.int().meta({ example: 800 }), url: z.string() })),
  width: z.int().meta({ description: 'Width of the largest variant', example: 1600 }),
  height: z.int().meta({ example: 1067 }),
});

/** Multipart body for image uploads, as Swagger shows it. */
export function uploadBody(extra: Record<string, { type: 'string'; description?: string }> = {}) {
  return {
    schema: {
      type: 'object' as const,
      required: ['file'],
      properties: {
        file: {
          type: 'string' as const,
          format: 'binary',
          description: 'jpg, png or webp, at most 5 MB',
        },
        ...extra,
      },
    },
  };
}
