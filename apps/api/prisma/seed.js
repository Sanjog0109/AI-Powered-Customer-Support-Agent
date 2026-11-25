import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const prisma = new PrismaClient();

function daysAgo(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date;
}

/**
 * Seeds local demonstration users, orders, tickets, messages, refunds,
 * escalations, internal notes, and audit events idempotently.
 */
export async function seedDatabase(client = prisma) {
  const customerPassHash = await bcrypt.hash('DemoCustomer!2026', 10);
  const staffPassHash = await bcrypt.hash('DemoStaff!2026', 10);
  const adminPassHash = await bcrypt.hash('DemoAdmin!2026', 10);

  const ananya = await client.user.upsert({
    where: { email: 'ananya.sharma@demo.commercecare.local' },
    update: { name: 'Ananya Sharma', role: 'CUSTOMER', isActive: true },
    create: {
      id: '10000000-0000-4000-8000-000000000001',
      name: 'Ananya Sharma',
      email: 'ananya.sharma@demo.commercecare.local',
      passwordHash: customerPassHash,
      role: 'CUSTOMER',
      isActive: true
    }
  });

  const rohan = await client.user.upsert({
    where: { email: 'rohan.verma@demo.commercecare.local' },
    update: { name: 'Rohan Verma', role: 'CUSTOMER', isActive: true },
    create: {
      id: '10000000-0000-4000-8000-000000000002',
      name: 'Rohan Verma',
      email: 'rohan.verma@demo.commercecare.local',
      passwordHash: customerPassHash,
      role: 'CUSTOMER',
      isActive: true
    }
  });

  const priya = await client.user.upsert({
    where: { email: 'priya.nair@staff.commercecare.local' },
    update: { name: 'Priya Nair', role: 'SUPPORT', isActive: true },
    create: {
      id: '10000000-0000-4000-8000-000000000003',
      name: 'Priya Nair',
      email: 'priya.nair@staff.commercecare.local',
      passwordHash: staffPassHash,
      role: 'SUPPORT',
      isActive: true
    }
  });

  const vikram = await client.user.upsert({
    where: { email: 'vikram.rao@staff.commercecare.local' },
    update: { name: 'Vikram Rao', role: 'ADMIN', isActive: true },
    create: {
      id: '10000000-0000-4000-8000-000000000004',
      name: 'Vikram Rao',
      email: 'vikram.rao@staff.commercecare.local',
      passwordHash: adminPassHash,
      role: 'ADMIN',
      isActive: true
    }
  });

  const ordersData = [
    {
      id: '20000000-0000-4000-8000-000000000001',
      orderNumber: 'ORD-2026-1001',
      customerId: ananya.id,
      status: 'DELIVERED',
      deliveryDate: daysAgo(7),
      totalAmount: '3200.00',
      items: [
        { name: 'Terracotta Ceramic Pour-Over Kettle', category: 'Home & Kitchen', quantity: 1, unitPrice: '2400.00', lineTotal: '2400.00' },
        { name: 'Unbleached Cotton Coffee Filters (Pack of 100)', category: 'Home & Kitchen', quantity: 2, unitPrice: '400.00', lineTotal: '800.00' }
      ]
    },
    {
      id: '20000000-0000-4000-8000-000000000002',
      orderNumber: 'ORD-2026-1002',
      customerId: ananya.id,
      status: 'DELIVERED',
      deliveryDate: daysAgo(5),
      totalAmount: '8499.00',
      items: [
        { name: 'Studio ANC Wireless Headphones', category: 'Electronics', quantity: 1, unitPrice: '8499.00', lineTotal: '8499.00' }
      ]
    },
    {
      id: '20000000-0000-4000-8000-000000000003',
      orderNumber: 'ORD-2026-1003',
      customerId: ananya.id,
      status: 'DELIVERED',
      deliveryDate: daysAgo(45),
      totalAmount: '1850.00',
      items: [
        { name: 'Linen Desk Organizer Tray', category: 'Stationery', quantity: 1, unitPrice: '1850.00', lineTotal: '1850.00' }
      ]
    },
    {
      id: '20000000-0000-4000-8000-000000000004',
      orderNumber: 'ORD-2026-1004',
      customerId: ananya.id,
      status: 'SHIPPED',
      deliveryDate: null,
      totalAmount: '2150.00',
      items: [
        { name: 'Handwoven Wool Throw Blanket', category: 'Home & Kitchen', quantity: 1, unitPrice: '2150.00', lineTotal: '2150.00' }
      ]
    },
    {
      id: '20000000-0000-4000-8000-000000000005',
      orderNumber: 'ORD-2026-1005',
      customerId: ananya.id,
      status: 'DELIVERED',
      deliveryDate: daysAgo(12),
      totalAmount: '6900.00',
      items: [
        { name: 'Ergonomic Walnut Monitor Riser', category: 'Electronics', quantity: 1, unitPrice: '6900.00', lineTotal: '6900.00' }
      ]
    },
    {
      id: '20000000-0000-4000-8000-000000000006',
      orderNumber: 'ORD-2026-2001',
      customerId: rohan.id,
      status: 'DELIVERED',
      deliveryDate: daysAgo(10),
      totalAmount: '4500.00',
      items: [
        { name: 'Mechanical Keycap & Switch Kit', category: 'Electronics', quantity: 1, unitPrice: '4500.00', lineTotal: '4500.00' }
      ]
    },
    {
      id: '20000000-0000-4000-8000-000000000007',
      orderNumber: 'ORD-2026-2002',
      customerId: rohan.id,
      status: 'PROCESSING',
      deliveryDate: null,
      totalAmount: '1299.00',
      items: [
        { name: 'Fountain Pen Ink Trio', category: 'Stationery', quantity: 1, unitPrice: '1299.00', lineTotal: '1299.00' }
      ]
    }
  ];

  for (const ord of ordersData) {
    const existing = await client.order.findUnique({ where: { orderNumber: ord.orderNumber } });
    if (!existing) {
      await client.order.create({
        data: {
          id: ord.id,
          orderNumber: ord.orderNumber,
          customerId: ord.customerId,
          status: ord.status,
          deliveryDate: ord.deliveryDate,
          totalAmount: ord.totalAmount,
          currency: 'INR',
          items: {
            create: ord.items
          }
        }
      });
    }
  }

  const ticketsData = [
    {
      id: '30000000-0000-4000-8000-000000000001',
      ticketNumber: 'TKT-2026-0001',
      customerId: ananya.id,
      orderId: '20000000-0000-4000-8000-000000000005',
      subject: 'Monitor riser arrived with corner dent',
      description: 'The walnut corner of ORD-2026-1005 has a shipping dent. Requesting a full refund.',
      category: 'RETURN_REFUND',
      status: 'ESCALATED',
      priority: 'HIGH',
      assignedToId: priya.id
    },
    {
      id: '30000000-0000-4000-8000-000000000002',
      ticketNumber: 'TKT-2026-0002',
      customerId: ananya.id,
      orderId: '20000000-0000-4000-8000-000000000004',
      subject: 'When will my wool throw arrive?',
      description: 'Order ORD-2026-1004 has been in shipped state for a couple of days.',
      category: 'DELIVERY',
      status: 'OPEN',
      priority: 'MEDIUM',
      assignedToId: null
    },
    {
      id: '30000000-0000-4000-8000-000000000003',
      ticketNumber: 'TKT-2026-0003',
      customerId: rohan.id,
      orderId: '20000000-0000-4000-8000-000000000006',
      subject: 'Partial refund for missing switch puller',
      description: 'Keycap kit arrived without the extra puller tool; received partial adjustment.',
      category: 'RETURN_REFUND',
      status: 'RESOLVED',
      priority: 'LOW',
      assignedToId: priya.id,
      resolvedAt: daysAgo(2)
    }
  ];

  for (const tkt of ticketsData) {
    const existing = await client.ticket.findUnique({ where: { ticketNumber: tkt.ticketNumber } });
    if (!existing) {
      await client.ticket.create({ data: tkt });
    }
  }

  const seedMessages = [
    {
      id: '40000000-0000-4000-8000-000000000001',
      ticketId: '30000000-0000-4000-8000-000000000001',
      senderType: 'CUSTOMER',
      senderUserId: ananya.id,
      content: 'My walnut monitor riser in ORD-2026-1005 arrived with a dented corner. Can I get a refund of ₹6,900?',
      visibility: 'CUSTOMER_VISIBLE'
    },
    {
      id: '40000000-0000-4000-8000-000000000002',
      ticketId: '30000000-0000-4000-8000-000000000001',
      senderType: 'AI',
      senderUserId: null,
      content: 'I checked order ORD-2026-1005. Because the requested refund of ₹6,900.00 exceeds the ₹5,000.00 automated review threshold under our sample return policy, your request has been submitted for human support review.',
      visibility: 'CUSTOMER_VISIBLE',
      metadata: {
        toolsUsed: ['get_order_details', 'search_return_policy'],
        policySections: ['return-and-refund-request-window', 'high-value-refund-review-threshold']
      }
    },
    {
      id: '40000000-0000-4000-8000-000000000003',
      ticketId: '30000000-0000-4000-8000-000000000002',
      senderType: 'CUSTOMER',
      senderUserId: ananya.id,
      content: 'Could you check the status of ORD-2026-1004?',
      visibility: 'CUSTOMER_VISIBLE'
    },
    {
      id: '40000000-0000-4000-8000-000000000004',
      ticketId: '30000000-0000-4000-8000-000000000003',
      senderType: 'CUSTOMER',
      senderUserId: rohan.id,
      content: 'The switch puller was missing from ORD-2026-2001. Can I request a ₹500 partial refund?',
      visibility: 'CUSTOMER_VISIBLE'
    },
    {
      id: '40000000-0000-4000-8000-000000000005',
      ticketId: '30000000-0000-4000-8000-000000000003',
      senderType: 'AI',
      senderUserId: null,
      content: 'Your ₹500.00 partial refund for ORD-2026-2001 has been processed via the simulated refund provider.',
      visibility: 'CUSTOMER_VISIBLE'
    }
  ];

  for (const msg of seedMessages) {
    const existing = await client.message.findUnique({ where: { id: msg.id } });
    if (!existing) {
      await client.message.create({ data: msg });
    }
  }

  const seedRefunds = [
    {
      id: '50000000-0000-4000-8000-000000000001',
      orderId: '20000000-0000-4000-8000-000000000005',
      ticketId: '30000000-0000-4000-8000-000000000001',
      requestedById: ananya.id,
      amount: '6900.00',
      currency: 'INR',
      reason: 'Corner dent on walnut monitor riser upon delivery',
      status: 'PENDING_REVIEW',
      idempotencyKey: 'seed-refund-1005-high-value',
      idempotencyPayloadHash: 'seed-hash-1005',
      policySnapshot: {
        policyVersion: '2026.1-demo',
        returnWindowDays: 30,
        thresholdInr: '5000.00',
        remainingBeforeRequest: '6900.00',
        sourceSections: ['eligible-orders', 'return-and-refund-request-window', 'high-value-refund-review-threshold']
      }
    },
    {
      id: '50000000-0000-4000-8000-000000000002',
      orderId: '20000000-0000-4000-8000-000000000006',
      ticketId: '30000000-0000-4000-8000-000000000003',
      requestedById: rohan.id,
      amount: '500.00',
      currency: 'INR',
      reason: 'Missing switch puller accessory in package',
      status: 'PROCESSED',
      idempotencyKey: 'seed-refund-2001-partial',
      idempotencyPayloadHash: 'seed-hash-2001',
      providerReference: 'SIM-REF-SEED-2001',
      processedAt: daysAgo(2),
      policySnapshot: {
        policyVersion: '2026.1-demo',
        returnWindowDays: 30,
        thresholdInr: '5000.00',
        remainingBeforeRequest: '4500.00',
        sourceSections: ['eligible-orders', 'refundable-amount-calculation']
      }
    }
  ];

  for (const rfd of seedRefunds) {
    const existing = await client.refund.findUnique({ where: { idempotencyKey: rfd.idempotencyKey } });
    if (!existing) {
      await client.refund.create({ data: rfd });
    }
  }

  const existingEscalation = await client.escalation.findUnique({
    where: { id: '60000000-0000-4000-8000-000000000001' }
  });
  if (!existingEscalation) {
    await client.escalation.create({
      data: {
        id: '60000000-0000-4000-8000-000000000001',
        ticketId: '30000000-0000-4000-8000-000000000001',
        refundId: '50000000-0000-4000-8000-000000000001',
        summary: 'High-value refund request (₹6,900.00) on ORD-2026-1005 for shipping corner dent.',
        priority: 'HIGH',
        status: 'OPEN',
        assignedToId: priya.id
      }
    });
  }

  const existingNote = await client.internalNote.findUnique({
    where: { id: '70000000-0000-4000-8000-000000000001' }
  });
  if (!existingNote) {
    await client.internalNote.create({
      data: {
        id: '70000000-0000-4000-8000-000000000001',
        ticketId: '30000000-0000-4000-8000-000000000001',
        authorId: priya.id,
        body: 'Seeded internal note: verify carrier damage report before approving high-value refund.'
      }
    });
  }

  const existingAudit = await client.auditEvent.findUnique({
    where: { id: '80000000-0000-4000-8000-000000000001' }
  });
  if (!existingAudit) {
    await client.auditEvent.create({
      data: {
        id: '80000000-0000-4000-8000-000000000001',
        actorUserId: vikram.id,
        action: 'DEMO_SEED_INITIALIZED',
        entityType: 'System',
        entityId: 'commercecare-demo',
        metadata: { note: 'Seeded demonstration accounts, orders, tickets, and sample refunds' }
      }
    });
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('seed.js')) {
  seedDatabase()
    .then(async () => {
      console.log('Seed completed successfully.');
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
