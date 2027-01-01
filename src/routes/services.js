import { Hono } from 'hono';
import { getSupabase } from '../index.js';
import { authMiddleware } from '../middlewares/auth.js';
import { cacheMiddleware } from '../middlewares/cache.middleware.js';
import { rateLimitMiddleware } from '../middlewares/rateLimit.middleware.js';
import { adaptController } from './migrated.js';
import servicesController from '../../backend/src/controllers/servicesController.js';
import { clearStaticCache } from '../utils/cache.util.js';

const router = new Hono();

async function getNegocioId(supabase, userId, env) {
  // 1. Check if owner of a negocio
  const { data: owned } = await supabase
    .from('negocios')
    .select('id')
    .eq('usuario_dono_id', userId)
    .maybeSingle();

  if (owned) return owned.id;

  // 2. Check if linked profissional
  const { data: linked } = await supabase
    .from('profissionais')
    .select('negocio_id')
    .eq('usuario_id', userId)
    .eq('ativo', true)
    .maybeSingle();

  if (linked) return linked.negocio_id;

  // 3. Dev fallback
  if (env.NODE_ENV !== 'production' && env.DEFAULT_NEGOCIO_ID) {
    return env.DEFAULT_NEGOCIO_ID;
  }

  return null;
}

router.get('/', authMiddleware, cacheMiddleware, async (c) => {
  const supabase = getSupabase(c);
  const user = c.get('user'); // Token payload: { userId: user.id }
  const userId = user?.userId;

  if (!userId) {
    return c.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, 401);
  }

  try {
    const negocioId = await getNegocioId(supabase, userId, c.env);

    if (!negocioId) {
      return c.json({
        error: 'Usuario sem negocio vinculado.',
        code: 'NEGOCIO_CONTEXT_REQUIRED'
      }, 403);
    }

    const { data: services, error } = await supabase
      .from('servicos')
      .select('*')
      .eq('negocio_id', negocioId)
      .eq('ativo', true)
      .order('nome', { ascending: true });

    if (error) {
      return c.json({ error: error.message }, 500);
    }

    const mapped = (services || []).map(row => ({
      id: row.id,
      name: row.nome,
      price: Number(row.preco || 0),
      active: row.ativo,
      negocio_id: row.negocio_id,
    }));

    return c.json(mapped);
  } catch (err) {
    return c.json({ error: err.message }, 500);
  }
});

router.post('/', authMiddleware, rateLimitMiddleware, async (c) => {
  const res = await adaptController(servicesController.create)(c);
  if (res.status === 201) {
    await clearStaticCache(c, '/services');
  }
  return res;
});

router.put('/:id', authMiddleware, rateLimitMiddleware, async (c) => {
  const res = await adaptController(servicesController.update)(c);
  if (res.status === 200) {
    await clearStaticCache(c, '/services');
  }
  return res;
});

router.delete('/:id', authMiddleware, rateLimitMiddleware, async (c) => {
  const res = await adaptController(servicesController.remove)(c);
  if (res.status === 204) {
    await clearStaticCache(c, '/services');
  }
  return res;
});

export default router;
