import { Hono } from 'hono';
import bcrypt from 'bcryptjs';
import { sign, verify } from 'hono/jwt';
import { getSupabase } from '../index.js';
import { authMiddleware } from '../middlewares/auth.js';
import { getJwtSecret } from '../utils/jwtSecret.js';
import AuthServiceRaw from '../../backend/src/services/authService.js';
import { tokenVersionMatches } from '../../backend/src/lib/tokenVersion.js';
import { verifyPassword } from 'worker-password-auth';
import authController from '../../backend/src/controllers/authController.js';
import { adaptController } from './migrated.js';
import { rateLimitMiddleware } from '../middlewares/rateLimit.middleware.js';

const router = new Hono();
const AuthService = AuthServiceRaw.default || AuthServiceRaw;

async function resolveUserContext(user, supabase, env) {
  const { data: ownedNegocio, error } = await supabase
    .from("negocios")
    .select("id")
    .eq("usuario_dono_id", user.id)
    .maybeSingle();

  if (error && error.code !== "PGRST116") throw error;

  if (ownedNegocio) {
    const { data: ownedProfissional } = await supabase
      .from("profissionais")
      .select("id")
      .eq("negocio_id", ownedNegocio.id)
      .eq("usuario_id", user.id)
      .maybeSingle();
    
    return {
      role: "admin",
      negocio_id: ownedNegocio.id,
      profissional_id: ownedProfissional?.id || null,
    };
  }

  const { data: linkedProfissional } = await supabase
    .from("profissionais")
    .select("id, negocio_id")
    .eq("usuario_id", user.id)
    .eq("ativo", true)
    .maybeSingle();

  if (linkedProfissional) {
    return {
      role: "profissional",
      negocio_id: linkedProfissional.negocio_id,
      profissional_id: linkedProfissional.id,
    };
  }

  if (env.NODE_ENV !== "production" && env.DEFAULT_NEGOCIO_ID) {
    return {
      role: env.DEFAULT_PROFISSIONAL_ID ? "profissional" : "admin",
      negocio_id: env.DEFAULT_NEGOCIO_ID,
      profissional_id: env.DEFAULT_PROFISSIONAL_ID || null,
    };
  }

  return {
    role: "admin",
    negocio_id: null,
    profissional_id: null,
  };
}

router.post('/login', rateLimitMiddleware, async (c) => {
  const supabase = getSupabase(c);
  
  let body;
  try {
    body = await c.req.json();
  } catch (e) {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const { email, password } = body || {};

  if (!email || !password) {
    return c.json({ error: "Email and password are required" }, 400);
  }

  try {
    const { data: user, error } = await supabase
      .from("usuarios")
      .select("*")
      .eq("email", email)
      .maybeSingle();

    if (error && error.code !== "PGRST116") {
      return c.json({ error: error.message, code: "INTERNAL_ERROR" }, 500);
    }

    if (!user) {
      return c.json({ error: "Invalid credentials" }, 401);
    }

    let isMatch = false;
    if (user.senha_hash && user.senha_hash.startsWith('$argon2id$')) {
      isMatch = await verifyPassword(password, user.senha_hash);
    } else {
      isMatch = await bcrypt.compare(password, user.senha_hash);
    }

    if (!isMatch) {
      return c.json({ error: "Invalid credentials" }, 401);
    }

    if (!user.email_verificado_em) {
      return c.json({
        error: "Confirme seu email antes de entrar.",
        code: "EMAIL_NOT_VERIFIED"
      }, 403);
    }

    // Resolve Context
    const context = await resolveUserContext(user, supabase, c.env);

    // Sign Tokens
    const secret = getJwtSecret(c);
    const tokenVersion = user.token_version || 1;

    const nowInSecs = Math.floor(Date.now() / 1000);
    const accessToken = await sign({
      userId: user.id,
      tokenVersion,
      exp: nowInSecs + 15 * 60
    }, secret, 'HS256');

    const refreshToken = await sign({
      userId: user.id,
      type: "refresh",
      tokenVersion,
      exp: nowInSecs + 30 * 24 * 60 * 60
    }, secret, 'HS256');

    return c.json({
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        nome: user.nome || email.split("@")[0],
        email: user.email,
        role: user.role || context.role,
        negocio_id: user.negocio_id || context.negocio_id,
        profissional_id: user.profissional_id || context.profissional_id,
      }
    });
  } catch (err) {
    return c.json({ error: err.message, code: "INTERNAL_ERROR" }, 500);
  }
});

// GET /auth/me
router.get('/me', authMiddleware, async (c) => {
  const userPayload = c.get('user');
  const supabase = getSupabase(c);
  try {
    const { data: user, error } = await supabase
      .from("usuarios")
      .select("*")
      .eq("id", userPayload.userId)
      .maybeSingle();

    if (error && error.code !== "PGRST116") {
      return c.json({ error: error.message, code: "INTERNAL_ERROR" }, 500);
    }

    if (!user) {
      return c.json({ error: "User not found" }, 404);
    }

    const context = await resolveUserContext(user, supabase, c.env);

    return c.json({
      id: user.id,
      nome: user.nome || user.email.split("@")[0],
      email: user.email,
      role: user.role || context.role,
      negocio_id: user.negocio_id || context.negocio_id,
      profissional_id: user.profissional_id || context.profissional_id,
    });
  } catch (err) {
    return c.json({ error: err.message, code: "INTERNAL_ERROR" }, 500);
  }
});

// POST /auth/refresh
router.post('/refresh', rateLimitMiddleware, async (c) => {
  let body;
  try {
    body = await c.req.json();
  } catch (e) {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const { refreshToken } = body || {};
  if (!refreshToken) {
    return c.json({ error: "refreshToken required" }, 400);
  }

  const secret = getJwtSecret(c);
  try {
    const decoded = await verify(refreshToken, secret, 'HS256');

    if (decoded.type !== "refresh") {
      return c.json({ error: "Invalid token" }, 400);
    }

    const user = await AuthService.getCurrentUser(decoded.userId);
    if (!tokenVersionMatches(decoded, user)) {
      return c.json({ error: "Invalid refresh token" }, 401);
    }

    const nowInSecs = Math.floor(Date.now() / 1000);
    const accessToken = await sign({
      userId: decoded.userId,
      tokenVersion: user.token_version || 1,
      exp: nowInSecs + 15 * 60
    }, secret, 'HS256');

    return c.json({ accessToken });
  } catch (err) {
    return c.json({ error: "Invalid refresh token" }, 401);
  }
});

// Mapeamento das rotas restantes do authController
router.post('/register', rateLimitMiddleware, adaptController(authController.register));
router.post('/verify-email', rateLimitMiddleware, adaptController(authController.verifyEmail));
router.post('/verify-code', rateLimitMiddleware, adaptController(authController.verifyEmailCode));
router.post('/resend-code', rateLimitMiddleware, adaptController(authController.resendEmailCode));
router.post('/forgot-password', rateLimitMiddleware, adaptController(authController.forgotPassword));
router.post('/reset-password', rateLimitMiddleware, adaptController(authController.resetPassword));

export default router;
