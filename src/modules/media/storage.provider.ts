export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

/** Uploaded images are content-addressed by a fresh key, so browsers and CDNs may cache them forever. */
export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
