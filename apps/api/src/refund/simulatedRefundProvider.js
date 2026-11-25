import crypto from 'node:crypto';

/**
 * Local simulated refund provider.
 * Idempotent by refundId; never connects to any real bank, card network, or payment rail.
 */
class SimulatedRefundProvider {
  constructor() {
    this.executedByRefundId = new Map();
    this.forcedFailure = false;
  }

  /**
   * Configures failure mode for automated failure-path tests.
   * @param {boolean} shouldFail
   */
  setForcedFailure(shouldFail) {
    this.forcedFailure = Boolean(shouldFail);
  }

  resetForTests() {
    this.executedByRefundId.clear();
    this.forcedFailure = false;
  }

  /**
   * Executes a simulated refund. Re-invoking with the same refundId returns the cached result.
   * @param {{ refundId: string, amount: string, currency: string, reason?: string }} params
   */
  async execute({ refundId, amount, currency = 'INR', reason = '' }) {
    if (this.executedByRefundId.has(refundId)) {
      return this.executedByRefundId.get(refundId);
    }

    if (this.forcedFailure || process.env.SIMULATE_REFUND_FAILURE === 'true' || reason.includes('__SIMULATE_FAILURE__')) {
      return {
        ok: false,
        providerReference: null,
        errorCode: 'SIMULATED_PROVIDER_ERROR',
        errorMessage: 'Simulated refund gateway rejected the transaction.'
      };
    }

    const digest = crypto.createHash('sha256').update(refundId).digest('hex').slice(0, 10).toUpperCase();
    const result = {
      ok: true,
      simulated: true,
      providerReference: `SIM-REF-${digest}`,
      amount,
      currency,
      processedAt: new Date().toISOString()
    };

    this.executedByRefundId.set(refundId, result);
    return result;
  }
}

export const simulatedRefundProvider = new SimulatedRefundProvider();
