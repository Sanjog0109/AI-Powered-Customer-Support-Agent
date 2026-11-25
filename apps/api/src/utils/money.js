import Decimal from 'decimal.js';

/**
 * Converts a Decimal/number/string to integer paise (1 INR = 100 paise)
 * to eliminate IEEE-754 floating-point drift.
 * @param {string|number|Decimal} value
 * @returns {number}
 */
export function toPaise(value) {
  const dec = new Decimal(value.toString());
  if (!dec.isFinite()) {
    throw new Error('Invalid monetary amount');
  }
  return dec.times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

/**
 * Formats integer paise to a fixed 2-decimal INR string.
 * @param {number} paise
 * @returns {string}
 */
export function fromPaise(paise) {
  return new Decimal(paise).div(100).toFixed(2);
}

/**
 * Formats any Prisma Decimal/number/string to a 2-decimal string.
 * @param {string|number|Decimal|null|undefined} value
 * @returns {string}
 */
export function formatMoney(value) {
  if (value === null || value === undefined) return '0.00';
  return new Decimal(value.toString()).toFixed(2);
}
