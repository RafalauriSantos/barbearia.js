import { verify } from 'hono/jwt';
import AuthServiceRaw from '../../backend/src/services/authService.js';
import { tokenVersionMatches } from '../../backend/src/lib/tokenVersion.js';
import { getJwtSecret } from '../utils/jwtSecret.js';

const AuthService = AuthServiceRaw.default || AuthServiceRaw;

export const authMiddleware = async (c, next) => {
  const authHeader = c.req.header('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return c.json({ error: 'Missing or invalid Authorization header' }, 401);
  }

  const token = match[1];
  const secret = getJwtSecret(c);

  try {
    const payload = await verify(token, secret, 'HS256');
    if (payload.type === 'refresh') {
      return c.json({ error: 'Invalid or expired token' }, 401);
    }
    const user = await AuthService.getCurrentUser(payload.userId);
    if (!tokenVersionMatches(payload, user)) {
      return c.json({ error: 'Invalid or expired token session' }, 401);
    }
    c.set('user', payload);
    await next();
  } catch (err) {
    console.error("Erro na autenticação:", err.message || err);
    return c.json({ error: 'Invalid or expired token' }, 401);
  }
};
