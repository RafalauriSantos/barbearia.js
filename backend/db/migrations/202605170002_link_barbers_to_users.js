exports.up = async function (knex) {
	await knex.raw(`
		ALTER TABLE public.profissionais
		ADD COLUMN IF NOT EXISTS usuario_id uuid REFERENCES public.usuarios (id) ON DELETE SET NULL;

		CREATE UNIQUE INDEX IF NOT EXISTS idx_profissionais_usuario_unique
		ON public.profissionais (usuario_id)
		WHERE usuario_id IS NOT NULL;

		CREATE INDEX IF NOT EXISTS idx_profissionais_negocio_usuario
		ON public.profissionais (negocio_id, usuario_id);
	`);
};

exports.down = async function (knex) {
	await knex.raw(`
		DROP INDEX IF EXISTS public.idx_profissionais_negocio_usuario;
		DROP INDEX IF EXISTS public.idx_profissionais_usuario_unique;
		ALTER TABLE public.profissionais DROP COLUMN IF EXISTS usuario_id;
	`);
};
