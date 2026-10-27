import { randomUUID } from 'node:crypto';

import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { Permission as P, type Permission, roleHas } from '../../src/common/auth/permissions.js';
import { UserRole } from '../../src/generated/prisma/client.js';
import {
  type AuthTestKit,
  bearer,
  createAuthTestApp,
  createStaff,
  loginCustomer,
  loginStaff,
  staffSession,
  uniqueEmail,
  uniquePhone,
  withCsrf,
} from './support/auth.js';

let kit: AuthTestKit;
const server = () => kit.app.getHttpServer();
let zoneId: string;
let inactiveZoneId: string;

beforeAll(async () => {
  kit = await createAuthTestApp();
  const zone = await kit.prisma.deliveryZone.create({
    data: { slug: `zone-${randomUUID()}`, nameBn: 'টেস্ট এলাকা', suggestedCharge: '100.00' },
  });
  const closed = await kit.prisma.deliveryZone.create({
    data: {
      slug: `zone-${randomUUID()}`,
      nameBn: 'বন্ধ এলাকা',
      suggestedCharge: '100.00',
      isActive: false,
    },
  });
  zoneId = zone.id;
  inactiveZoneId = closed.id;
});

afterAll(async () => {
  await kit.close();
});

beforeEach(async () => {
  await kit.reset();
});

describe('customer profile and addresses', () => {
  const address = { zoneId: '', addressLine: 'বাড়ি ১২, রোড ৩, হালিশহর', landmark: 'মসজিদের পাশে' };

  it('reads and updates the profile, rejecting fields it does not allow', async () => {
    const session = await loginCustomer(kit, uniquePhone());
    const updated = await request(server())
      .patch('/api/v1/customers/me')
      .set(...bearer(session.accessToken))
      .send({ name: 'করিম' })
      .expect(200);
    expect(updated.body).toMatchObject({ name: 'করিম', addresses: [] });
    await request(server())
      .patch('/api/v1/customers/me')
      .set(...bearer(session.accessToken))
      .send({ isBlocked: false })
      .expect(400);
    await request(server())
      .patch('/api/v1/customers/me')
      .set(...bearer(session.accessToken))
      .send({ phone: '01700000000' })
      .expect(400);
  });

  it('keeps exactly one default address and moves it when the default is removed', async () => {
    const { accessToken } = await loginCustomer(kit, uniquePhone());
    const auth = bearer(accessToken);
    const first = await request(server())
      .post('/api/v1/customers/me/addresses')
      .set(...auth)
      .send({ ...address, zoneId, label: 'বাসা' })
      .expect(201);
    expect(first.body).toMatchObject({
      isDefault: true,
      zone: { id: zoneId, nameBn: 'টেস্ট এলাকা' },
    });
    const second = await request(server())
      .post('/api/v1/customers/me/addresses')
      .set(...auth)
      .send({ ...address, zoneId, label: 'অফিস' })
      .expect(201);
    expect(second.body).toMatchObject({ isDefault: false });

    await request(server())
      .patch(`/api/v1/customers/me/addresses/${(second.body as { id: string }).id}`)
      .set(...auth)
      .send({ isDefault: true })
      .expect(200);
    let list = await request(server())
      .get('/api/v1/customers/me/addresses')
      .set(...auth)
      .expect(200);
    expect(
      (list.body as { label: string; isDefault: boolean }[]).map((a) => [a.label, a.isDefault]),
    ).toEqual([
      ['অফিস', true],
      ['বাসা', false],
    ]);

    await request(server())
      .delete(`/api/v1/customers/me/addresses/${(second.body as { id: string }).id}`)
      .set(...auth)
      .expect(204);
    list = await request(server())
      .get('/api/v1/customers/me/addresses')
      .set(...auth)
      .expect(200);
    expect(
      (list.body as { label: string; isDefault: boolean }[]).map((a) => [a.label, a.isDefault]),
    ).toEqual([['বাসা', true]]);

    // The default cannot simply stop being the default; another address has to take over.
    await request(server())
      .patch(`/api/v1/customers/me/addresses/${(first.body as { id: string }).id}`)
      .set(...auth)
      .send({ isDefault: false })
      .expect(422);
  });

  it('makes the first address the default even when isDefault is false', async () => {
    const { accessToken } = await loginCustomer(kit, uniquePhone());
    const created = await request(server())
      .post('/api/v1/customers/me/addresses')
      .set(...bearer(accessToken))
      .send({ ...address, zoneId, isDefault: false })
      .expect(201);
    expect(created.body).toMatchObject({ isDefault: true });
  });

  it('refuses zones that are not served', async () => {
    const { accessToken } = await loginCustomer(kit, uniquePhone());
    const response = await request(server())
      .post('/api/v1/customers/me/addresses')
      .set(...bearer(accessToken))
      .send({ ...address, zoneId: inactiveZoneId })
      .expect(422);
    expect(response.body).toMatchObject({ code: 'UNPROCESSABLE' });
  });

  it("answers 404 for another customer's address (BOLA)", async () => {
    const owner = await loginCustomer(kit, uniquePhone());
    const intruder = await loginCustomer(kit, uniquePhone());
    const created = await request(server())
      .post('/api/v1/customers/me/addresses')
      .set(...bearer(owner.accessToken))
      .send({ ...address, zoneId })
      .expect(201);
    const id = (created.body as { id: string }).id;

    await request(server())
      .patch(`/api/v1/customers/me/addresses/${id}`)
      .set(...bearer(intruder.accessToken))
      .send({ label: 'x' })
      .expect(404);
    await request(server())
      .delete(`/api/v1/customers/me/addresses/${id}`)
      .set(...bearer(intruder.accessToken))
      .expect(404);
    const intruderList = await request(server())
      .get('/api/v1/customers/me/addresses')
      .set(...bearer(intruder.accessToken))
      .expect(200);
    expect(intruderList.body).toEqual([]);
  });
});

describe('role matrix', () => {
  // Every Phase 4 admin route with the permission it needs. 404s for the random id count as "allowed".
  const fakeId = randomUUID();
  const routes: {
    method: 'get' | 'post' | 'patch';
    path: string;
    permission: Permission;
    body?: object;
  }[] = [
    { method: 'get', path: '/api/v1/admin/staff', permission: P.StaffManage },
    { method: 'get', path: `/api/v1/admin/staff/${fakeId}`, permission: P.StaffManage },
    {
      method: 'patch',
      path: `/api/v1/admin/staff/${fakeId}`,
      permission: P.StaffManage,
      body: { name: 'x' },
    },
    {
      method: 'post',
      path: `/api/v1/admin/staff/${fakeId}/reset-password`,
      permission: P.StaffManage,
    },
    { method: 'post', path: `/api/v1/admin/staff/${fakeId}/deactivate`, permission: P.StaffManage },
    { method: 'post', path: `/api/v1/admin/staff/${fakeId}/activate`, permission: P.StaffManage },
    { method: 'get', path: '/api/v1/admin/customers', permission: P.CustomersRead },
    { method: 'get', path: `/api/v1/admin/customers/${fakeId}`, permission: P.CustomersRead },
    {
      method: 'patch',
      path: `/api/v1/admin/customers/${fakeId}`,
      permission: P.CustomersWrite,
      body: { notes: 'x' },
    },
    {
      method: 'post',
      path: `/api/v1/admin/customers/${fakeId}/block`,
      permission: P.CustomersWrite,
      body: { reason: 'xyz' },
    },
    {
      method: 'post',
      path: `/api/v1/admin/customers/${fakeId}/unblock`,
      permission: P.CustomersWrite,
    },
    { method: 'get', path: '/api/v1/admin/audit', permission: P.AuditRead },
  ];

  it('answers 401 without a token and with a customer token', async () => {
    const customer = await loginCustomer(kit, uniquePhone());
    for (const route of routes) {
      await request(server())[route.method](route.path).send(route.body).expect(401);
      await request(server())
        [route.method](route.path)
        .set(...bearer(customer.accessToken))
        .send(route.body)
        .expect(401);
    }
  });

  it.each(Object.values(UserRole))(
    '%s gets exactly the routes its permissions allow',
    async (role) => {
      const { accessToken } = await staffSession(kit, role);
      for (const route of routes) {
        const response = await request(server())
          [route.method](route.path)
          .set(...bearer(accessToken))
          .send(route.body);
        const label = `${role} ${route.method.toUpperCase()} ${route.path}`;
        if (roleHas(role, [route.permission])) {
          expect([200, 404], label).toContain(response.status);
        } else {
          expect(response.status, label).toBe(403);
        }
      }
    },
  );
});

describe('admin staff', () => {
  it('creates an account with a temporary password that must be changed first', async () => {
    const admin = await staffSession(kit, UserRole.SUPER_ADMIN);
    const email = uniqueEmail('new');
    const created = await request(server())
      .post('/api/v1/admin/staff')
      .set(...bearer(admin.accessToken))
      .send({ email, name: 'নতুন কর্মী', role: 'KITCHEN', phone: '+880 1812-345678' })
      .expect(201);
    const body = created.body as {
      user: { id: string; phone: string; mustChangePassword: boolean };
      temporaryPassword: string;
    };
    expect(body.user).toMatchObject({ phone: '01812345678', mustChangePassword: true });

    const session = await loginStaff(kit, email, body.temporaryPassword);
    await request(server())
      .get('/api/v1/auth/me')
      .set(...bearer(session.accessToken))
      .expect(200);
    await request(server())
      .get('/api/v1/admin/customers')
      .set(...bearer(session.accessToken))
      .expect(403);

    await request(server())
      .post('/api/v1/admin/staff')
      .set(...bearer(admin.accessToken))
      .send({ email, name: 'x', role: 'KITCHEN' })
      .expect(409);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({
      where: { action: 'staff.create', entityId: body.user.id },
    });
    expect(audit.actorId).toBe(admin.user.id);
    expect(JSON.stringify(audit.after)).not.toContain(body.temporaryPassword);
    expect(JSON.stringify(audit.after)).toContain('018****5678');
  });

  it('links RIDER accounts to exactly one rider', async () => {
    const admin = await staffSession(kit, UserRole.SUPER_ADMIN);
    const rider = await kit.prisma.rider.create({ data: { name: 'Test Rider' } });
    const post = (body: object) =>
      request(server())
        .post('/api/v1/admin/staff')
        .set(...bearer(admin.accessToken))
        .send(body);

    await post({ email: uniqueEmail(), name: 'r', role: 'RIDER' }).expect(422);
    await post({ email: uniqueEmail(), name: 'm', role: 'MANAGER', riderId: rider.id }).expect(422);
    await post({ email: uniqueEmail(), name: 'r', role: 'RIDER', riderId: rider.id }).expect(201);
    await post({ email: uniqueEmail(), name: 'r2', role: 'RIDER', riderId: rider.id }).expect(409);
  });

  it('ends sessions on a role change and records before and after', async () => {
    const admin = await staffSession(kit, UserRole.SUPER_ADMIN);
    const target = await staffSession(kit, UserRole.ACCOUNTANT);
    await request(server())
      .patch(`/api/v1/admin/staff/${target.user.id}`)
      .set(...bearer(admin.accessToken))
      .send({ role: 'MANAGER' })
      .expect(200);
    await request(server())
      .get('/api/v1/auth/me')
      .set(...bearer(target.accessToken))
      .expect(401);

    const audit = await kit.prisma.auditLog.findFirstOrThrow({
      where: { action: 'staff.update', entityId: target.user.id },
    });
    expect(audit.before).toMatchObject({ role: 'ACCOUNTANT' });
    expect(audit.after).toMatchObject({ role: 'MANAGER' });
    await request(server())
      .patch(`/api/v1/admin/staff/${target.user.id}`)
      .set(...bearer(admin.accessToken))
      .send({ passwordHash: 'x' })
      .expect(400);
  });

  it('protects the last active SUPER_ADMIN and refuses self-deactivation', async () => {
    const admin = await staffSession(kit, UserRole.SUPER_ADMIN);
    const others = await kit.prisma.user.findMany({
      where: { role: UserRole.SUPER_ADMIN, isActive: true, id: { not: admin.user.id } },
      select: { id: true },
    });
    await kit.prisma.user.updateMany({
      where: { id: { in: others.map((o) => o.id) } },
      data: { isActive: false },
    });
    try {
      const self = await request(server())
        .post(`/api/v1/admin/staff/${admin.user.id}/deactivate`)
        .set(...bearer(admin.accessToken))
        .expect(409);
      expect(self.body).toMatchObject({ code: 'CONFLICT' });
      const demote = await request(server())
        .patch(`/api/v1/admin/staff/${admin.user.id}`)
        .set(...bearer(admin.accessToken))
        .send({ role: 'MANAGER' })
        .expect(409);
      expect(demote.body).toMatchObject({ code: 'LAST_SUPER_ADMIN' });

      // Two admins demoting each other at once: the lock lets only one through.
      const second = await staffSession(kit, UserRole.SUPER_ADMIN);
      const results = await Promise.all([
        request(server())
          .patch(`/api/v1/admin/staff/${second.user.id}`)
          .set(...bearer(admin.accessToken))
          .send({ role: 'MANAGER' }),
        request(server())
          .patch(`/api/v1/admin/staff/${admin.user.id}`)
          .set(...bearer(second.accessToken))
          .send({ role: 'MANAGER' }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(
        await kit.prisma.user.count({ where: { role: UserRole.SUPER_ADMIN, isActive: true } }),
      ).toBe(1);
    } finally {
      await kit.prisma.user.updateMany({
        where: { id: { in: others.map((o) => o.id) } },
        data: { isActive: true },
      });
    }
  });

  it('resets a password: ends sessions, clears a lock, forces a change', async () => {
    const admin = await staffSession(kit, UserRole.SUPER_ADMIN);
    const target = await staffSession(kit, UserRole.KITCHEN);
    await kit.prisma.user.update({
      where: { id: target.user.id },
      data: { lockedUntil: new Date(Date.now() + 600_000), failedLoginCount: 3 },
    });

    const reset = await request(server())
      .post(`/api/v1/admin/staff/${target.user.id}/reset-password`)
      .set(...bearer(admin.accessToken))
      .expect(200);
    await request(server())
      .get('/api/v1/auth/me')
      .set(...bearer(target.accessToken))
      .expect(401);
    await withCsrf(request(server()).post('/api/v1/auth/refresh'))
      .set('Cookie', target.cookie)
      .send({ subject: 'staff' })
      .expect(401);
    const updated = await kit.prisma.user.findUniqueOrThrow({ where: { id: target.user.id } });
    expect([updated.mustChangePassword, updated.lockedUntil, updated.failedLoginCount]).toEqual([
      true,
      null,
      0,
    ]);
    await loginStaff(
      kit,
      target.user.email,
      (reset.body as { temporaryPassword: string }).temporaryPassword,
    );
  });

  it('deactivates and reactivates', async () => {
    const admin = await staffSession(kit, UserRole.SUPER_ADMIN);
    const target = await staffSession(kit, UserRole.MANAGER);
    await request(server())
      .post(`/api/v1/admin/staff/${target.user.id}/deactivate`)
      .set(...bearer(admin.accessToken))
      .expect(200);
    await request(server())
      .get('/api/v1/auth/me')
      .set(...bearer(target.accessToken))
      .expect(401);
    await request(server())
      .post(`/api/v1/admin/staff/${target.user.id}/activate`)
      .set(...bearer(admin.accessToken))
      .expect(200);
    await loginStaff(kit, target.user.email);
  });

  it('lists and searches staff', async () => {
    const admin = await staffSession(kit, UserRole.SUPER_ADMIN);
    const target = await createStaff(kit, { role: UserRole.KITCHEN, name: 'Unique Kitchen Name' });
    const response = await request(server())
      .get('/api/v1/admin/staff')
      .query({ q: 'unique kitchen', role: 'KITCHEN', pageSize: 50 })
      .set(...bearer(admin.accessToken))
      .expect(200);
    expect(response.body).toMatchObject({ data: [{ id: target.id }], meta: { total: 1, page: 1 } });
  });
});

describe('admin customers', () => {
  it('finds customers by a phone fragment (Bangla digits too) or by name', async () => {
    const admin = await staffSession(kit, UserRole.ACCOUNTANT);
    const phone = uniquePhone();
    const customer = await kit.prisma.customer.create({ data: { phone, name: 'Rahima Unique' } });
    const fragment = phone.slice(-6);
    const bangla = fragment.replace(/\d/g, (digit) => '০১২৩৪৫৬৭৮৯'.charAt(Number(digit)));

    for (const q of [fragment, bangla, 'rahima uni']) {
      const response = await request(server())
        .get('/api/v1/admin/customers')
        .query({ q })
        .set(...bearer(admin.accessToken))
        .expect(200);
      expect((response.body as { data: { id: string }[] }).data.map((c) => c.id)).toContain(
        customer.id,
      );
    }
  });

  it('shows detail with addresses, updates notes and audits block with the reason', async () => {
    const manager = await staffSession(kit, UserRole.MANAGER);
    const phone = uniquePhone();
    const session = await loginCustomer(kit, phone);
    await request(server())
      .post('/api/v1/customers/me/addresses')
      .set(...bearer(session.accessToken))
      .send({ zoneId, addressLine: 'বাড়ি ৭, চকবাজার' })
      .expect(201);
    const customer = await kit.prisma.customer.findUniqueOrThrow({ where: { phone } });

    const detail = await request(server())
      .get(`/api/v1/admin/customers/${customer.id}`)
      .set(...bearer(manager.accessToken))
      .expect(200);
    expect(detail.body).toMatchObject({
      phone,
      orderCount: 0,
      addresses: [{ addressLine: 'বাড়ি ৭, চকবাজার', isDefault: true }],
    });
    await request(server())
      .patch(`/api/v1/admin/customers/${customer.id}`)
      .set(...bearer(manager.accessToken))
      .send({ notes: 'VIP' })
      .expect(200);
    await request(server())
      .patch(`/api/v1/admin/customers/${customer.id}`)
      .set(...bearer(manager.accessToken))
      .send({ isBlocked: true })
      .expect(400);

    await request(server())
      .post(`/api/v1/admin/customers/${customer.id}/block`)
      .set(...bearer(manager.accessToken))
      .send({ reason: 'ভুয়া অর্ডার' })
      .expect(200);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({
      where: { action: 'customer.block', entityId: customer.id },
    });
    expect(audit.after).toMatchObject({ reason: 'ভুয়া অর্ডার', isBlocked: true });
    expect(JSON.stringify(audit)).not.toContain(phone);
    await request(server())
      .post(`/api/v1/admin/customers/${customer.id}/unblock`)
      .set(...bearer(manager.accessToken))
      .expect(200);
  });
});

describe('audit log', () => {
  it('lists entries newest first with filters and the actor', async () => {
    const admin = await staffSession(kit, UserRole.SUPER_ADMIN);
    const target = await createStaff(kit);
    await request(server())
      .post(`/api/v1/admin/staff/${target.id}/deactivate`)
      .set(...bearer(admin.accessToken))
      .expect(200);

    const response = await request(server())
      .get('/api/v1/admin/audit')
      .query({ action: 'staff.deactivate', entityId: target.id })
      .set(...bearer(admin.accessToken))
      .expect(200);
    expect(response.body).toMatchObject({
      data: [
        {
          action: 'staff.deactivate',
          entity: 'User',
          entityId: target.id,
          actor: { id: admin.user.id },
          before: { isActive: true },
          after: { isActive: false },
        },
      ],
      meta: { total: 1 },
    });
    await request(server())
      .get('/api/v1/admin/audit')
      .query({ bogus: 1 })
      .set(...bearer(admin.accessToken))
      .expect(400);
  });
});
