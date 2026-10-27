import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { type Observable, tap } from 'rxjs';

const PUBLIC_CACHE_KEY = 'cache:public';

/** Shared caches may keep it a minute and serve it stale for five more while revalidating. */
export const PUBLIC_CACHE_CONTROL = 'public, max-age=0, s-maxage=60, stale-while-revalidate=300';

/**
 * Marks a public GET as cacheable. Tags may contain `:param` placeholders filled from the route, e.g.
 * `product::slug`. Express adds the weak ETag and answers If-None-Match with 304.
 */
export const PublicCache = (...tags: string[]): MethodDecorator =>
  SetMetadata(PUBLIC_CACHE_KEY, tags);

@Injectable()
export class PublicCacheInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const tags = this.reflector.get<string[] | undefined>(PUBLIC_CACHE_KEY, context.getHandler());
    if (!tags) return next.handle();
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const params = request.params as Record<string, string | undefined>;
    const resolved = tags.map((tag) =>
      tag.replace(/:([a-zA-Z]+)$/, (_, name: string) => params[name] ?? name),
    );
    return next.handle().pipe(
      tap(() => {
        response.setHeader('Cache-Control', PUBLIC_CACHE_CONTROL);
        response.setHeader('X-Cache-Tags', resolved.join(','));
        // Appended, not set: CORS already varies on Origin, and a shared cache must keep that.
        response.vary('Accept-Encoding');
      }),
    );
  }
}
