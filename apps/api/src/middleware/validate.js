/**
 * Validates request body, params, and query using Zod schemas.
 * Attaches parsed values to req.validated.
 */
export function validate({ body, params, query }) {
  return (req, _res, next) => {
    try {
      req.validated = {};
      if (params) req.validated.params = params.parse(req.params);
      if (query) req.validated.query = query.parse(req.query);
      if (body) req.validated.body = body.parse(req.body);
      next();
    } catch (err) {
      next(err);
    }
  };
}
