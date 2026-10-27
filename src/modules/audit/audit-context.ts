import { AsyncLocalStorage } from 'node:async_hooks';

import { Injectable } from '@nestjs/common';

import type { AuditEntity } from './audit-actions.js';

export interface AuditStore {
  before?: unknown;
  after?: unknown;
  entity?: AuditEntity;
  entityId?: string;
}

/**
 * Per-request slot for what the interceptor cannot see: the row as it was before the change, extra
 * detail for the after state, and the id of an entity that is not in the route.
 */
@Injectable()
export class AuditContext {
  private readonly storage = new AsyncLocalStorage<AuditStore>();

  run<T>(store: AuditStore, callback: () => T): T {
    return this.storage.run(store, callback);
  }

  setBefore(value: unknown): void {
    const store = this.storage.getStore();
    if (store) store.before = value;
  }

  /** Replaces the response as the recorded "after", e.g. to add a reason the response does not carry. */
  setAfter(value: unknown): void {
    const store = this.storage.getStore();
    if (store) store.after = value;
  }

  /** For routes whose entity depends on the caller, e.g. logout-all by a staff member or a customer. */
  setEntity(entity: AuditEntity, id: string): void {
    const store = this.storage.getStore();
    if (store) {
      store.entity = entity;
      store.entityId = id;
    }
  }

  /** A reorder records the group it reordered ("all" for a whole list) and the new order. */
  setOrder(ids: readonly string[], groupId?: string | null): void {
    const store = this.storage.getStore();
    if (store) {
      store.entityId = groupId ?? 'all';
      store.after = { ids };
    }
  }

  setEntityId(id: string): void {
    const store = this.storage.getStore();
    if (store) store.entityId = id;
  }
}
