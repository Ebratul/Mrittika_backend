import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { mergeMap, Observable } from 'rxjs';

import type { AuthenticatedRequest } from '../../common/auth/principal.js';
import type { AuditedRoute, AuditStore } from './audit.interface.js';
import { AuditService } from './audit.service.js';
import { AuditContext } from './audit-context.js';
import { AUDITED_KEY } from './audited.decorator.js';

function idOf(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const candidate =
    (value as { id?: unknown; user?: { id?: unknown } }).id ??
    (value as { user?: { id?: unknown } }).user?.id;
  return typeof candidate === 'string' ? candidate : undefined;
}

/** Records routes marked @Audited once they succeed; failures are not audited here. */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
    private readonly context: AuditContext,
  ) {}

  intercept(execution: ExecutionContext, next: CallHandler): Observable<unknown> {
    const route = this.reflector.get<AuditedRoute | undefined>(AUDITED_KEY, execution.getHandler());
    if (!route) return next.handle();
    const request = execution.switchToHttp().getRequest<Request & AuthenticatedRequest>();
    const store: AuditStore = {};

    // The handler runs inside run(), so services can reach the store through AsyncLocalStorage.
    return new Observable<unknown>((subscriber) =>
      this.context.run(store, () =>
        next
          .handle()
          .pipe(
            mergeMap(async (result: unknown) => {
              const params = request.params as Record<string, string | undefined>;
              await this.audit.record({
                actorId: request.principal?.kind === 'staff' ? request.principal.id : null,
                action: route.action,
                entity: store.entity ?? route.entity,
                entityId:
                  store.entityId ?? params.id ?? idOf(result) ?? request.principal?.id ?? 'unknown',
                before: store.before,
                after: store.after ?? result,
                ip: request.ip ?? null,
                userAgent: request.get('user-agent') ?? null,
              });
              return result;
            }),
          )
          .subscribe(subscriber),
      ),
    );
  }
}
