import { randomUUID } from 'node:crypto';

import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { DiscoveryService, MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PERMISSIONS_KEY } from '../../src/common/auth/decorators.js';
import { type Permission, roleHas } from '../../src/common/auth/permissions.js';
import { UserRole } from '../../src/generated/prisma/client.js';
import { type AuthTestKit, bearer, createAuthTestApp, staffSession } from './support/auth.js';

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
interface Route {
  method: Method;
  path: string;
  permissions: Permission[];
}

const METHODS: Partial<Record<RequestMethod, Method>> = {
  [RequestMethod.GET]: 'get',
  [RequestMethod.POST]: 'post',
  [RequestMethod.PATCH]: 'patch',
  [RequestMethod.PUT]: 'put',
  [RequestMethod.DELETE]: 'delete',
};

// Path parameters get values that pass validation but match nothing, so allowed calls end in 400 or 404.
const PARAMS: Record<string, string> = { key: 'order.minLeadHours', slug: 'no-such-page' };

let kit: AuthTestKit;
let routes: Route[];
let ipCounter = 0;
const server = () => kit.app.getHttpServer();
const nextIp = () => `203.0.113.${String((ipCounter += 1) % 250)}`;

/** Every staff route under /admin and /kitchen with the permissions the guard will demand, read from the controllers. */
function adminRoutes(): Route[] {
  const reflector = kit.app.get(Reflector);
  const discovery = new DiscoveryService(kit.app.get(ModulesContainer));
  const scanner = new MetadataScanner();
  const found: Route[] = [];
  for (const wrapper of discovery.getControllers()) {
    const metatype: unknown = wrapper.metatype;
    const instance: unknown = wrapper.instance;
    if (typeof metatype !== 'function' || typeof instance !== 'object' || !instance) continue;
    const base = String(Reflect.getMetadata(PATH_METADATA, metatype) ?? '');
    // Rider routes also need a linked Rider row; their own suite covers them.
    if (!base.startsWith('admin') && !base.startsWith('kitchen')) continue;
    const prototype = Object.getPrototypeOf(instance) as object;
    for (const name of scanner.getAllMethodNames(prototype)) {
      const handler = (prototype as Record<string, unknown>)[name];
      if (typeof handler !== 'function') continue;
      const method = METHODS[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];
      if (!method) continue;
      const sub = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
      const path =
        `/api/v1/${[base, sub].filter((part) => part && part !== '/').join('/')}`.replace(
          /:(\w+)/g,
          (_, param: string) => PARAMS[param] ?? randomUUID(),
        );
      const permissions =
        reflector.getAllAndOverride<Permission[] | undefined>(PERMISSIONS_KEY, [
          handler,
          metatype,
        ]) ?? [];
      found.push({ method, path, permissions });
    }
  }
  return found;
}

beforeAll(async () => {
  kit = await createAuthTestApp({ env: { TRUST_PROXY: 'loopback' } });
  routes = adminRoutes();
});

afterAll(async () => {
  await kit.close();
});

describe('permission matrix for every admin route', () => {
  it('finds the admin routes and every one declares a permission', () => {
    expect(routes.length).toBeGreaterThan(70);
    expect(routes.filter((route) => route.permissions.length === 0)).toEqual([]);
  });

  it('rejects anonymous callers', async () => {
    for (const route of routes) {
      const response = await request(server())
        [route.method](route.path)
        .set('X-Forwarded-For', nextIp());
      expect(response.status, `${route.method.toUpperCase()} ${route.path}`).toBe(401);
    }
  });

  it.each(Object.values(UserRole))(
    '%s reaches exactly the routes its permissions allow',
    async (role) => {
      const token = bearer((await staffSession(kit, role)).accessToken);
      for (const route of routes) {
        const response = await request(server())
          [route.method](route.path)
          .set(...token)
          .set('X-Forwarded-For', nextIp())
          .send({});
        const label = `${role} ${route.method.toUpperCase()} ${route.path}`;
        if (roleHas(role, route.permissions))
          expect([401, 403], label).not.toContain(response.status);
        else expect(response.status, label).toBe(403);
      }
    },
  );
});
