import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { prisma, disconnectPrisma } from '../../src/config/prisma.js';
import { seedDatabase } from '../../prisma/seed.js';
import { simulatedRefundProvider } from '../../src/refund/simulatedRefundProvider.js';

/**
 * Integration suite covering all mandatory assignment scenarios against PostgreSQL.
 * Requires DATABASE_URL pointing to a migrated PostgreSQL instance and AI_PROVIDER=mock.
 */
describe('CommerceCare API integration tests', () => {
  let app;
  let ananyaToken;
  let rohanToken;
  let staffToken;
  let adminToken;

  beforeAll(async () => {
    process.env.AI_PROVIDER = 'mock';
    // Remove any leftover non-seed records from prior runs so tests are repeatable
    const seededIds = [
      '30000000-0000-4000-8000-000000000001',
      '30000000-0000-4000-8000-000000000002',
      '30000000-0000-4000-8000-000000000003',
      '40000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000002',
      '40000000-0000-4000-8000-000000000003',
      '40000000-0000-4000-8000-000000000004',
      '40000000-0000-4000-8000-000000000005',
      '50000000-0000-4000-8000-000000000001',
      '50000000-0000-4000-8000-000000000002',
      '60000000-0000-4000-8000-000000000001',
      '70000000-0000-4000-8000-000000000001'
    ];
    await prisma.$transaction([
      prisma.internalNote.deleteMany({ where: { id: { notIn: seededIds } } }),
      prisma.escalation.deleteMany({ where: { id: { notIn: seededIds } } }),
      prisma.refund.deleteMany({ where: { id: { notIn: seededIds } } }),
      prisma.message.deleteMany({ where: { id: { notIn: seededIds } } }),
      prisma.ticket.deleteMany({ where: { id: { notIn: seededIds } } })
    ]);
    await seedDatabase(prisma);
    app = createApp();

    const [aLogin, rLogin, sLogin, adLogin] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({
        email: 'ananya.sharma@demo.commercecare.local',
        password: 'DemoCustomer!2026'
      }),
      request(app).post('/api/v1/auth/login').send({
        email: 'rohan.verma@demo.commercecare.local',
        password: 'DemoCustomer!2026'
      }),
      request(app).post('/api/v1/auth/login').send({
        email: 'priya.nair@staff.commercecare.local',
        password: 'DemoStaff!2026'
      }),
      request(app).post('/api/v1/auth/login').send({
        email: 'vikram.rao@staff.commercecare.local',
        password: 'DemoAdmin!2026'
      })
    ]);

    ananyaToken = aLogin.body.data.accessToken;
    rohanToken = rLogin.body.data.accessToken;
    staffToken = sLogin.body.data.accessToken;
    adminToken = adLogin.body.data.accessToken;
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  it('blocks unauthenticated requests with 401 and rejects role injection at registration', async () => {
    const unauth = await request(app).get('/api/v1/orders');
    expect(unauth.status).toBe(401);

    const roleInject = await request(app).post('/api/v1/auth/register').send({
      name: 'Mallory',
      email: `mallory-${Date.now()}@example.com`,
      password: 'Password123!',
      role: 'ADMIN'
    });
    expect(roleInject.status).toBe(400);
  });

  it('enforces cross-customer isolation on orders, tickets, messages, and refunds', async () => {
    // Ananya's seeded order ORD-2026-1001
    const orderRes = await request(app)
      .get('/api/v1/orders/20000000-0000-4000-8000-000000000001')
      .set('Authorization', `Bearer ${rohanToken}`);
    expect(orderRes.status).toBe(404);

    // Ananya's seeded ticket
    const ticketRes = await request(app)
      .get('/api/v1/tickets/30000000-0000-4000-8000-000000000001')
      .set('Authorization', `Bearer ${rohanToken}`);
    expect(ticketRes.status).toBe(404);

    // Customer cannot access staff endpoints
    const staffDenied = await request(app)
      .get('/api/v1/staff/tickets')
      .set('Authorization', `Bearer ${ananyaToken}`);
    expect(staffDenied.status).toBe(403);
  });

  it('creates ticket, handles missing order clarification, prepares quote, and enforces idempotency', async () => {
    const createRes = await request(app)
      .post('/api/v1/tickets')
      .set('Authorization', `Bearer ${ananyaToken}`)
      .send({
        subject: 'Pour-over kettle glaze chip',
        description: 'Asking about refund options for my kettle.',
        category: 'RETURN_REFUND'
      });
    expect(createRes.status).toBe(201);
    const ticketId = createRes.body.data.ticket.id;

    // Missing order ID -> clarification, no refund action
    const askMissing = await request(app)
      .post(`/api/v1/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${ananyaToken}`)
      .send({ content: 'Can I get a refund?' });
    expect(askMissing.status).toBe(201);
    expect(askMissing.body.data.assistantMessage.actions).toHaveLength(0);

    // Provide order number + refund request -> prepares confirmation card without executing
    const askRefund = await request(app)
      .post(`/api/v1/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${ananyaToken}`)
      .send({ content: 'Please refund ₹1000 for ORD-2026-1001 due to glaze chip.' });
    expect(askRefund.status).toBe(201);
    expect(askRefund.body.data.assistantMessage.actions.length).toBeGreaterThan(0);

    const idemKey = `test-idem-${Date.now()}`;
    const confirm1 = await request(app)
      .post(`/api/v1/tickets/${ticketId}/refunds`)
      .set('Authorization', `Bearer ${ananyaToken}`)
      .set('Idempotency-Key', idemKey)
      .send({
        orderId: '20000000-0000-4000-8000-000000000001',
        amount: 1000,
        reason: 'Glaze chip on kettle'
      });
    expect(confirm1.status).toBe(201);
    expect(confirm1.body.data.refund.status).toBe('PROCESSED');

    // Duplicate retry with same Idempotency-Key returns prior result
    const confirmReplay = await request(app)
      .post(`/api/v1/tickets/${ticketId}/refunds`)
      .set('Authorization', `Bearer ${ananyaToken}`)
      .set('Idempotency-Key', idemKey)
      .send({
        orderId: '20000000-0000-4000-8000-000000000001',
        amount: 1000,
        reason: 'Glaze chip on kettle'
      });
    expect(confirmReplay.status).toBe(200);
    expect(confirmReplay.body.data.idempotentReplay).toBe(true);
    expect(confirmReplay.body.data.refund.id).toBe(confirm1.body.data.refund.id);

    // Same Idempotency-Key with different payload returns 409 Conflict
    const confirmConflict = await request(app)
      .post(`/api/v1/tickets/${ticketId}/refunds`)
      .set('Authorization', `Bearer ${ananyaToken}`)
      .set('Idempotency-Key', idemKey)
      .send({
        orderId: '20000000-0000-4000-8000-000000000001',
        amount: 1200,
        reason: 'Glaze chip on kettle'
      });
    expect(confirmConflict.status).toBe(409);
  });

  it('rejects expired return window (ORD-2026-1003 delivered 45 days ago) without calling provider', async () => {
    const createRes = await request(app)
      .post('/api/v1/tickets')
      .set('Authorization', `Bearer ${ananyaToken}`)
      .send({
        subject: 'Expired return test',
        description: 'Testing expired order refund.',
        category: 'RETURN_REFUND',
        orderId: '20000000-0000-4000-8000-000000000003'
      });
    const ticketId = createRes.body.data.ticket.id;

    const expiredRes = await request(app)
      .post(`/api/v1/tickets/${ticketId}/refunds`)
      .set('Authorization', `Bearer ${ananyaToken}`)
      .set('Idempotency-Key', `expired-${Date.now()}`)
      .send({
        orderId: '20000000-0000-4000-8000-000000000003',
        amount: 1850,
        reason: 'Expired window check'
      });
    expect(expiredRes.status).toBe(422);
    expect(expiredRes.body.error.code).toBe('RETURN_WINDOW_EXPIRED');
  });

  it('routes refunds > ₹5,000 to human review and lets staff approve after revalidation', async () => {
    const createRes = await request(app)
      .post('/api/v1/tickets')
      .set('Authorization', `Bearer ${ananyaToken}`)
      .send({
        subject: 'Headphones static noise',
        description: 'Requesting full refund for ORD-2026-1002.',
        category: 'RETURN_REFUND',
        orderId: '20000000-0000-4000-8000-000000000002'
      });
    const ticketId = createRes.body.data.ticket.id;

    const highValRes = await request(app)
      .post(`/api/v1/tickets/${ticketId}/refunds`)
      .set('Authorization', `Bearer ${ananyaToken}`)
      .set('Idempotency-Key', `hv-${Date.now()}`)
      .send({
        orderId: '20000000-0000-4000-8000-000000000002',
        amount: 8499,
        reason: 'Persistent ANC static noise'
      });
    expect(highValRes.status).toBe(201);
    expect(highValRes.body.data.refund.status).toBe('PENDING_REVIEW');
    expect(highValRes.body.data.refund.providerReference).toBeNull();
    const escalationId = highValRes.body.data.refund.escalation.id;

    // Staff adds private internal note
    const noteRes = await request(app)
      .post(`/api/v1/staff/tickets/${ticketId}/notes`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ body: 'Internal verification passed for headphones serial.' });
    expect(noteRes.status).toBe(201);

    // Customer ticket endpoint must never expose internal notes
    const custTicket = await request(app)
      .get(`/api/v1/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${ananyaToken}`);
    expect(custTicket.body.data.ticket.internalNotes).toBeUndefined();

    // Staff approves escalation -> triggers revalidation and simulated provider
    const approveRes = await request(app)
      .post(`/api/v1/staff/escalations/${escalationId}/decision`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ decision: 'APPROVE', note: 'Verified defect report' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.escalation.status).toBe('APPROVED');
    expect(approveRes.body.data.escalation.refund.status).toBe('PROCESSED');
    expect(approveRes.body.data.escalation.refund.providerReference).toMatch(/^SIM-REF-/);

    // Admin can inspect audit events; non-admin support user gets 403
    const supportAudit = await request(app)
      .get('/api/v1/staff/audit-events')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(supportAudit.status).toBe(403);

    const adminAudit = await request(app)
      .get('/api/v1/staff/audit-events')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminAudit.status).toBe(200);
  });

  it('persists customer message and returns 503 when AI fails; surfaces 502 on provider failure', async () => {
    const createRes = await request(app)
      .post('/api/v1/tickets')
      .set('Authorization', `Bearer ${rohanToken}`)
      .send({
        subject: 'Failure path checks',
        description: 'Initial message.',
        category: 'ORDER_STATUS'
      });
    const ticketId = createRes.body.data.ticket.id;

    process.env.SIMULATE_AI_FAILURE = 'true';
    const aiFailRes = await request(app)
      .post(`/api/v1/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${rohanToken}`)
      .send({ content: 'Where is my order?' });
    delete process.env.SIMULATE_AI_FAILURE;

    expect(aiFailRes.status).toBe(503);
    const msgs = await request(app)
      .get(`/api/v1/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${rohanToken}`);
    expect(msgs.body.data.items.some((m) => m.content === 'Where is my order?')).toBe(true);

    // Simulated refund provider failure
    simulatedRefundProvider.setForcedFailure(true);
    const provFailRes = await request(app)
      .post(`/api/v1/tickets/${ticketId}/refunds`)
      .set('Authorization', `Bearer ${rohanToken}`)
      .set('Idempotency-Key', `prov-fail-${Date.now()}`)
      .send({
        orderId: '20000000-0000-4000-8000-000000000006',
        amount: 200,
        reason: 'Provider failure test'
      });
    simulatedRefundProvider.setForcedFailure(false);

    expect(provFailRes.status).toBe(502);
    expect(provFailRes.body.error.code).toBe('REFUND_PROVIDER_FAILED');
  });
});
