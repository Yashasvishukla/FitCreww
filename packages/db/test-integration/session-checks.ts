import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { PrismaClient } from '@prisma/client';
import { expect } from 'vitest';
import { hashPassword } from '../src/index.js';
import { memberFixture } from './members.js';

const port = '37581';
const origin = `http://127.0.0.1:${port}`;

async function signIn(email: string, password: string) {
  const csrf = await fetch(origin + '/api/auth/csrf');
  const { csrfToken } = await csrf.json() as { csrfToken: string };
  const cookie = csrf.headers.getSetCookie().map((header) => header.split(';')[0]).join('; ');
  const response = await fetch(origin + '/api/auth/callback/credentials', {
    method: 'POST', redirect: 'manual', headers: { cookie, 'X-Auth-Return-Redirect': '1' },
    body: new URLSearchParams({ csrfToken, email, password }),
  });
  const session = response.headers.getSetCookie().find((header) => header.startsWith('authjs.session-token='));
  if (!session) throw new Error('No session was issued for the test account.');
  return { cookie: session.split(';')[0]! };
}

export async function checkSessions(admin: PrismaClient, app: PrismaClient) {
  if (!process.env.APP_DATABASE_URL) throw new Error('A restricted application test database is required.');
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', port], {
    cwd: resolve(process.cwd(), '../../apps/web'), stdio: ['ignore', 'ignore', 'inherit'],
    env: {
      PATH: process.env.PATH, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1',
      AUTH_SECRET: randomUUID(), AUTH_URL: origin, AUTH_TRUST_HOST: 'true', APP_BASE_URL: origin,
      DATABASE_URL: process.env.APP_DATABASE_URL, AZURE_STORAGE_CONNECTION_STRING: '', AZURE_STORAGE_CONTAINER: '',
    },
  });
  try {
    for (let attempt = 0; attempt < 80; attempt++) {
      if (server.exitCode !== null) throw new Error('Unable to start the test server.');
      if ((await fetch(origin + '/sign-in').catch(() => null))?.ok) break;
      await delay(125);
    }
    const { tenantId, owner, coach, coachParty, partner, member, first, x, yesterday } = await memberFixture(admin, app);
    const password = randomUUID();
    await admin.user.updateMany({ where: { id: { in: [owner, coach, partner, member.id] } }, data: { passwordHash: await hashPassword(password) } });
    const login = (id: string) => signIn(`${id}@fitcrew.test`, password);
    const coachSession = await login(coach);
    const partnerSession = await login(partner);
    const ownerSession = await login(owner);
    const memberSession = await signIn(member.email, password);
    const get = (path: string, headers: { cookie: string }, tenant = tenantId) =>
      fetch(origin + path + '?tenantId=' + tenant + '&clientId=' + first, { headers, redirect: 'manual' });

    expect((await get('/api/clients', { cookie: '' })).status).toBe(401);
    expect((await get('/api/clients', coachSession, randomUUID())).status).toBe(403);
    expect((await (await get('/api/clients', ownerSession)).json()).length).toBe(2);
    expect((await get('/api/clients/evaluation', memberSession)).status).toBe(200);
    const members = await (await get('/api/clients', partnerSession)).json();
    expect(members).toHaveLength(1);
    expect(members[0]).not.toHaveProperty('subscription');
    expect((await (await get('/api/organizations', partnerSession)).json())[0]).not.toHaveProperty('agreementTerms');
    for (const path of ['/api/clients/nutrition', '/api/clients/evaluation', '/api/training/dashboard', '/api/money']) {
      expect((await get(path, partnerSession)).status).toBe(403);
    }
    const nutritionUrl = origin + '/api/clients/nutrition';
    const scanParams = new URLSearchParams({ tenantId, clientId: first, barcode: '8901719134845' });
    expect((await fetch(`${nutritionUrl}?${scanParams}`, { headers: partnerSession })).status).toBe(403);
    const manualLog = await fetch(nutritionUrl, {
      method: 'POST', headers: { ...memberSession, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId, clientId: first, foodName: 'Oats', mealType: 'breakfast', nutrition: { calories: 150 } }),
    });
    expect(manualLog.status).toBe(400);
    const detail = await get('/clients/' + first, partnerSession);
    expect(detail.status).toBe(200);
    const html = await detail.text();
    expect(html).toContain('View progress summaries');
    expect(html).not.toMatch(/totalContractValue|remainingBalance|postureNotes|3500\.00/);

    expect((await (await get('/api/money', coachSession)).json()).subscriptions).toHaveLength(2);
    expect((await get('/api/settlements', partnerSession)).status).toBe(403);
    expect((await get('/api/settlements', coachSession, randomUUID())).status).toBe(403);
    expect(await (await get('/money', ownerSession)).text()).toContain('Collect a client payment');
    expect(await (await get('/earnings', coachSession)).text()).toContain('Net earnings this month');
    const crossSite = await fetch(origin + '/api/settlements', {
      method: 'PATCH', headers: { ...ownerSession, 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
      body: JSON.stringify({ tenantId }),
    });
    expect(crossSite.status).toBe(403);
    await admin.roleAssignment.updateMany({ where: { partyId: coachParty, scopeId: x }, data: { validTo: yesterday } });
    expect((await (await get('/api/clients', coachSession)).json()).map((c: { name: string }) => c.name)).toEqual(['Second member']);
    expect((await (await get('/api/money', coachSession)).json()).subscriptions).toHaveLength(1);
    await admin.roleAssignment.updateMany({ where: { partyId: coachParty }, data: { validTo: yesterday } });
    expect((await get('/api/money', coachSession)).status).toBe(403);
    expect((await get('/api/training/dashboard', coachSession)).status).toBe(403);
    const withdraw = (headers: { cookie: string }) => fetch(origin + '/api/media/consent', {
      method: 'DELETE', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId, clientId: first }),
    });
    expect((await withdraw(partnerSession)).status).toBe(403);
    expect((await withdraw(memberSession)).status).toBe(200);
    await admin.tenant.update({ where: { id: tenantId }, data: { status: 'suspended' } });
    expect((await get('/api/clients', ownerSession)).status).toBe(403);
    expect((await (await fetch(origin + '/dashboard', { headers: ownerSession })).text())).not.toContain(tenantId);
  } finally {
    server.kill('SIGTERM');
  }
}
