const CODE_LIMIT = 100 * 1024;

export function error(res, status, code, message, details = {}) {
  return res.status(status).json({ error: { code, message, ...details } });
}

export function requireLanguage(req, res, next) {
  if (!req.team.language) return error(res, 409, 'language_required', 'Choose a language before entering the arena.');
  next();
}

export function validateCode(res, code) {
  if (typeof code !== 'string') {
    error(res, 400, 'validation_error', 'Code must be text.');
    return false;
  }
  if (Buffer.byteLength(code) > CODE_LIMIT) {
    error(res, 413, 'payload_too_large', 'Code must be at most 100 KB.');
    return false;
  }
  return true;
}

export function cors(origins) {
  return (req, res, next) => {
    const origin = req.get('Origin');
    res.vary('Origin');
    if (origin && origins.includes(origin)) {
      res.set({
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      });
      if (req.method === 'OPTIONS') return res.sendStatus(204);
    }
    next();
  };
}

export function handleError(err, _req, res, next) {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.too.large') return error(res, 413, 'payload_too_large', 'Request body is too large.');
  if (err.type === 'entity.parse.failed') return error(res, 400, 'validation_error', 'Send valid JSON.');
  return error(res, 500, 'server_error', 'Something went wrong.');
}
