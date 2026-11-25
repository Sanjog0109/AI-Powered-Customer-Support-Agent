import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { formatMoney, fromPaise, toPaise } from '../utils/money.js';
import { calculateRemainingRefundablePaise } from './refundPolicy.js';

function serializeOrder(order) {
  const refunds = order.refunds || [];
  const remainingPaise = calculateRemainingRefundablePaise(order.totalAmount, refunds);

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    deliveryDate: order.deliveryDate,
    totalAmount: formatMoney(order.totalAmount),
    remainingRefundableAmount: fromPaise(remainingPaise),
    currency: order.currency,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: (order.items || []).map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      quantity: item.quantity,
      unitPrice: formatMoney(item.unitPrice),
      lineTotal: formatMoney(item.lineTotal)
    })),
    tickets: (order.tickets || []).map((t) => ({
      id: t.id,
      ticketNumber: t.ticketNumber,
      subject: t.subject,
      status: t.status,
      priority: t.priority,
      createdAt: t.createdAt
    })),
    refunds: refunds.map((r) => ({
      id: r.id,
      amount: formatMoney(r.amount),
      currency: r.currency,
      status: r.status,
      reason: r.reason,
      providerReference: r.providerReference,
      requestedAt: r.requestedAt,
      processedAt: r.processedAt
    }))
  };
}

/**
 * Lists paginated orders owned by the authenticated customer.
 */
export async function listCustomerOrders({ customerId, page = 1, limit = 15 }) {
  const skip = (page - 1) * limit;
  const [total, orders] = await Promise.all([
    prisma.order.count({ where: { customerId } }),
    prisma.order.findMany({
      where: { customerId },
      include: {
        items: true,
        refunds: { select: { id: true, amount: true, currency: true, status: true, reason: true, providerReference: true, requestedAt: true, processedAt: true } }
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit
    })
  ]);

  return {
    items: orders.map(serializeOrder),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    }
  };
}

/**
 * Fetches one order strictly scoped to the authenticated customer.
 * Returns generic 404 when not found or owned by another user.
 */
export async function getCustomerOrder({ customerId, orderIdOrNumber }) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderIdOrNumber);
  const where = isUuid
    ? { id: orderIdOrNumber, customerId }
    : { orderNumber: orderIdOrNumber.toUpperCase(), customerId };

  const order = await prisma.order.findFirst({
    where,
    include: {
      items: true,
      tickets: {
        where: { customerId },
        orderBy: { createdAt: 'desc' }
      },
      refunds: {
        where: { requestedById: customerId },
        orderBy: { createdAt: 'desc' }
      }
    }
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }

  return serializeOrder(order);
}

/**
 * Returns customer-scoped dashboard summary data.
 */
export async function getCustomerDashboard({ customerId }) {
  const [recentOrders, recentTickets, recentRefunds, openTicketsCount, pendingRefundsCount, totalOrdersCount] =
    await Promise.all([
      prisma.order.findMany({
        where: { customerId },
        include: { items: true, refunds: { select: { amount: true, status: true } } },
        orderBy: { createdAt: 'desc' },
        take: 5
      }),
      prisma.ticket.findMany({
        where: { customerId },
        include: { order: { select: { id: true, orderNumber: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 5
      }),
      prisma.refund.findMany({
        where: { requestedById: customerId },
        include: { order: { select: { id: true, orderNumber: true } } },
        orderBy: { createdAt: 'desc' },
        take: 5
      }),
      prisma.ticket.count({
        where: { customerId, status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'ESCALATED'] } }
      }),
      prisma.refund.count({
        where: { requestedById: customerId, status: { in: ['PENDING_CONFIRMATION', 'PENDING_REVIEW', 'PROCESSING'] } }
      }),
      prisma.order.count({ where: { customerId } })
    ]);

  return {
    summary: {
      totalOrders: totalOrdersCount,
      openTickets: openTicketsCount,
      pendingRefunds: pendingRefundsCount
    },
    recentOrders: recentOrders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      deliveryDate: o.deliveryDate,
      totalAmount: formatMoney(o.totalAmount),
      remainingRefundableAmount: fromPaise(calculateRemainingRefundablePaise(o.totalAmount, o.refunds)),
      currency: o.currency,
      itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
      createdAt: o.createdAt
    })),
    recentTickets: recentTickets.map((t) => ({
      id: t.id,
      ticketNumber: t.ticketNumber,
      subject: t.subject,
      category: t.category,
      status: t.status,
      priority: t.priority,
      order: t.order,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt
    })),
    recentRefunds: recentRefunds.map((r) => ({
      id: r.id,
      orderId: r.orderId,
      orderNumber: r.order?.orderNumber || null,
      ticketId: r.ticketId,
      amount: formatMoney(r.amount),
      currency: r.currency,
      status: r.status,
      providerReference: r.providerReference,
      requestedAt: r.requestedAt,
      processedAt: r.processedAt
    }))
  };
}

/**
 * Limited order summary returned to Gemini tool handlers (never exposes other users or PII).
 */
export async function getLimitedOrderSummaryForAgent({ customerId, orderIdOrNumber }) {
  const order = await getCustomerOrder({ customerId, orderIdOrNumber });
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    deliveryDate: order.deliveryDate ? new Date(order.deliveryDate).toISOString().slice(0, 10) : null,
    totalAmountInr: order.totalAmount,
    remainingRefundableInr: order.remainingRefundableAmount,
    currency: order.currency,
    items: order.items.map((item) => ({
      name: item.name,
      category: item.category,
      quantity: item.quantity,
      lineTotalInr: item.lineTotal
    })),
    refundCount: order.refunds.length,
    totalRefundedOrPendingInr: fromPaise(toPaise(order.totalAmount) - toPaise(order.remainingRefundableAmount))
  };
}
