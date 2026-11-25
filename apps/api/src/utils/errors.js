/**
 * Standard application error carrying HTTP status, error code, and safe validation details.
 */
export class AppError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} code
   * @param {string} message
   * @param {Array<object>} [details]
   */
  constructor(statusCode, code, message, details = []) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function ok(res, data, statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    data,
    meta: { requestId: res.req.requestId }
  });
}
