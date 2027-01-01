exports.up = async function (knex) {
	await knex.raw(`
		ALTER TABLE public.profissionais
		ADD COLUMN IF NOT EXISTS email varchar;

		CREATE TABLE IF NOT EXISTS public.convites_profissionais (
			id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
			negocio_id uuid NOT NULL REFERENCES public.negocios (id) ON DELETE CASCADE,
			profissional_id uuid NOT NULL REFERENCES public.profissionais (id) ON DELETE CASCADE,
			email varchar NOT NULL,
			token_hash varchar NOT NULL UNIQUE,
			expira_em timestamptz NOT NULL,
			aceito_em timestamptz,
			revogado_em timestamptz,
			criado_por_usuario_id uuid REFERENCES public.usuarios (id) ON DELETE SET NULL,
			criado_em timestamptz NOT NULL DEFAULT now()
		);

		CREATE INDEX IF NOT EXISTS idx_convites_profissionais_negocio
		ON public.convites_profissionais (negocio_id, criado_em);

		CREATE INDEX IF NOT EXISTS idx_convites_profissionais_profissional_status
		ON public.convites_profissionais (profissional_id, aceito_em, revogado_em, expira_em);
	`);
};

exports.down = async function (knex) {
	await knex.raw(`
		DROP INDEX IF EXISTS public.idx_convites_profissionais_profissional_status;
		DROP INDEX IF EXISTS public.idx_convites_profissionais_negocio;
		DROP TABLE IF EXISTS public.convites_profissionais;
		ALTER TABLE public.profissionais DROP COLUMN IF EXISTS email;
	`);
};
