import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { UserRole } from '../../src/generated/prisma/client.js';
import { type AuthTestKit, bearer, createAuthTestApp, staffSession } from './support/auth.js';

const TOKEN = 'agent-token-'.padEnd(40, 'x');
const API_KEY = 'sk-test-0123456789-wxyz';
const REPLY = {
  reply: 'বিফ ডালা আছে',
  products: [{ slug: 'beef-dala', name: 'বিফ ডালা', price: '1000.00', imageUrl: null }],
  mode: 'llm',
};
const SETTINGS = {
  enabled: true,
  baseUrl: null,
  model: 'test-model',
  embeddingBaseUrl: null,
  embeddingModel: 'test-embedding',
  langsmithProject: null,
  instructions: null,
  dailyModelReplies: 500,
};

interface AgentCall {
  path: string | undefined;
  token: string | undefined;
  body: { message?: string; llm: Record<string, unknown> | null };
}

let agent: Server;
let calls: AgentCall[] = [];
let agentStatus = 200;
let kit: AuthTestKit;
let owner: [string, string];
const server = () => kit.app.getHttpServer();
const save = (body: object) =>
  request(server())
    .put('/api/v1/admin/chatbot')
    .set(...owner)
    .send(body);
const ask = (message = 'ajker khabar ki ki ache?') =>
  request(server()).post('/api/v1/chat').send({ message });

beforeAll(async () => {
  agent = createServer((incoming, response) => {
    let text = '';
    incoming.on('data', (chunk: Buffer) => (text += chunk.toString()));
    incoming.on('end', () => {
      calls.push({
        path: incoming.url,
        token: incoming.headers.authorization,
        body: JSON.parse(text || '{}') as AgentCall['body'],
      });
      response.writeHead(agentStatus, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify(
          incoming.url === '/check' ? { model: 'invalid_key', embeddings: null } : REPLY,
        ),
      );
    });
  });
  await new Promise<void>((resolve) => agent.listen(0, '127.0.0.1', resolve));
  kit = await createAuthTestApp({
    env: {
      CHATBOT_AGENT_URL: `http://127.0.0.1:${String((agent.address() as AddressInfo).port)}`,
      CHATBOT_AGENT_TOKEN: TOKEN,
      SETTINGS_ENCRYPTION_KEY: 'settings-key-'.padEnd(40, 'x'),
    },
  });
  owner = bearer((await staffSession(kit, UserRole.SUPER_ADMIN)).accessToken);
});

afterAll(async () => {
  await kit.close();
  await new Promise((resolve) => agent.close(resolve));
});

beforeEach(async () => {
  await kit.reset();
  await kit.prisma.siteSetting.deleteMany({ where: { key: 'chatbot' } });
  calls = [];
  agentStatus = 200;
});

describe('chat', () => {
  it('answers without a model until a key is saved', async () => {
    const response = await ask().expect(200);
    expect(response.body).toEqual({ reply: REPLY.reply, products: REPLY.products });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      path: '/chat',
      token: `Bearer ${TOKEN}`,
      body: { llm: null },
    });
  });

  it('sends the saved model and key to the agent', async () => {
    await save({ ...SETTINGS, apiKey: API_KEY }).expect(200);
    await ask().expect(200);
    expect(calls[0]?.body.llm).toMatchObject({ apiKey: API_KEY, model: 'test-model' });
  });

  it('stops paying for replies over the daily budget', async () => {
    await save({ ...SETTINGS, apiKey: API_KEY, dailyModelReplies: 1 }).expect(200);
    await ask().expect(200);
    await ask().expect(200);
    expect(calls.map((call) => call.body.llm !== null)).toEqual([true, false]);
  });

  it('can be switched off', async () => {
    await request(server()).get('/api/v1/chat').expect(200, { enabled: true });
    await save({ ...SETTINGS, enabled: false }).expect(200);
    await request(server()).get('/api/v1/chat').expect(200, { enabled: false });
    await ask().expect(503);
    expect(calls).toHaveLength(0);
  });

  it('answers 503 when the agent fails, 400 for bad input and 429 when hurried', async () => {
    agentStatus = 500;
    await ask().expect(503);
    agentStatus = 200;
    await ask('').expect(400);
    await ask('x'.repeat(501)).expect(400);
    for (let sent = 3; sent < 10; sent += 1) await ask().expect(200);
    await ask().expect(429);
  });
});

describe('chatbot settings', () => {
  it('never returns, audits or stores a readable key', async () => {
    const saved = await save({ ...SETTINGS, apiKey: API_KEY }).expect(200);
    expect(saved.body).toMatchObject({ apiKeyHint: '…wxyz', model: 'test-model' });
    const read = await request(server())
      .get('/api/v1/admin/chatbot')
      .set(...owner)
      .expect(200);
    const all = await request(server())
      .get('/api/v1/admin/site-settings')
      .set(...owner)
      .expect(200);
    const row = await kit.prisma.siteSetting.findUniqueOrThrow({ where: { key: 'chatbot' } });
    const audit = await kit.prisma.auditLog.findMany({ where: { entityId: 'chatbot' } });
    expect(audit.length).toBeGreaterThan(0);
    const everything = JSON.stringify([saved.body, read.body, all.body, row, audit]);
    expect(everything).not.toContain(API_KEY);
    expect(Object.keys(all.body as object)).not.toContain('chatbot');
  });

  it('keeps a key that is left out and removes one set to null', async () => {
    await save({ ...SETTINGS, apiKey: API_KEY }).expect(200);
    const kept = await save({ ...SETTINGS, model: 'other' }).expect(200);
    expect(kept.body).toMatchObject({ apiKeyHint: '…wxyz', model: 'other' });
    const removed = await save({ ...SETTINGS, apiKey: null }).expect(200);
    expect(removed.body).toMatchObject({ apiKeyHint: null });
  });

  it('does not send a stored key to a new address', async () => {
    await save({ ...SETTINGS, apiKey: API_KEY, embeddingApiKey: API_KEY }).expect(200);
    const moved = { ...SETTINGS, baseUrl: 'https://elsewhere.example/v1' };
    await save(moved).expect(422);
    await save({ ...moved, apiKey: API_KEY }).expect(422);
    await save({ ...SETTINGS, embeddingBaseUrl: 'https://elsewhere.example/v1' }).expect(422);
    await save({ ...moved, apiKey: API_KEY, embeddingApiKey: API_KEY }).expect(200);
  });

  it('refuses addresses that would carry the key in the clear', async () => {
    for (const baseUrl of ['http://llm.example/v1', 'ftp://llm.example', 'https://a:b@llm.example'])
      await save({ ...SETTINGS, baseUrl }).expect(400);
    await save({ ...SETTINGS, baseUrl: 'http://localhost:11434/v1' }).expect(200);
  });

  it('reports what the providers say', async () => {
    const check = () =>
      request(server())
        .post('/api/v1/admin/chatbot/check')
        .set(...owner)
        .expect(200);
    expect((await check()).body).toEqual({
      agent: 'ok',
      model: 'not_configured',
      embeddings: 'not_configured',
    });
    await save({ ...SETTINGS, apiKey: API_KEY }).expect(200);
    expect((await check()).body).toEqual({ agent: 'ok', model: 'invalid_key', embeddings: 'ok' });
    agentStatus = 500;
    expect((await check()).body).toMatchObject({ agent: 'unreachable' });
  });
});
