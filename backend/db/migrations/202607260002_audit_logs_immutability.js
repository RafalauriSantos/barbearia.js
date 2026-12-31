exports.up = async function (knex) {
	await knex.raw(`
		-- Ensure audit_logs table exists
		CREATE TABLE IF NOT EXISTS public.audit_logs (
			id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
			created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			negocio_id UUID REFERENCES public.negocios(id) ON DELETE SET NULL,
			user_id UUID REFERENCES public.usuarios(id) ON DELETE SET NULL,
			user_role TEXT,
			action TEXT NOT NULL,
			resource_type TEXT NOT NULL,
			resource_id TEXT,
			old_values JSONB,
			new_values JSONB,
			ip_address TEXT,
			user_agent TEXT,
			request_id TEXT,
			success BOOLEAN NOT NULL DEFAULT true,
			failure_reason TEXT,
			metadata JSONB DEFAULT '{}'::jsonb
		);

		-- Blocks every UPDATE/DELETE on audit_logs. The only exception is the anonymization done by
		-- anonimizar_titular_audit_logs (flag set inside that function): user_id/negocio_id may go to NULL, nothing else changes.
		CREATE OR REPLACE FUNCTION public.prevent_audit_log_tampering()
		RETURNS TRIGGER AS $$
		BEGIN
			IF TG_OP = 'UPDATE'
				AND current_setting('app.audit_anonimizando', true) = 'on'
				AND (to_jsonb(NEW) - 'user_id' - 'negocio_id') = (to_jsonb(OLD) - 'user_id' - 'negocio_id')
				AND (NEW.user_id IS NULL OR NEW.user_id = OLD.user_id)
				AND (NEW.negocio_id IS NULL OR NEW.negocio_id = OLD.negocio_id)
			THEN
				RETURN NEW;
			END IF;
			RAISE EXCEPTION 'Audit logs are immutable.';
		END;
		$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

		-- Trigger executing BEFORE UPDATE OR DELETE for each row
		DROP TRIGGER IF EXISTS trg_prevent_audit_log_tampering ON public.audit_logs;
		CREATE TRIGGER trg_prevent_audit_log_tampering
		BEFORE UPDATE OR DELETE ON public.audit_logs
		FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_tampering();

		-- Erasure of a data subject: run this before deleting the user and/or the negocio, otherwise the
		-- ON DELETE SET NULL of the FKs hits the trigger above. Clears user_id and negocio_id of the subject's logs
		-- (the negocios owned by p_user_id count as the subject's). Returns how many logs were changed.
		-- Other personal data in the logs (ip_address, user_agent, metadata, old/new_values) is not touched here.
		CREATE OR REPLACE FUNCTION public.anonimizar_titular_audit_logs(
			p_user_id uuid DEFAULT NULL,
			p_negocio_id uuid DEFAULT NULL
		) RETURNS integer AS $$
		DECLARE
			v_negocios uuid[];
			v_count integer;
		BEGIN
			IF p_user_id IS NULL AND p_negocio_id IS NULL THEN
				RAISE EXCEPTION 'ANONIMIZACAO_TITULAR_REQUIRED';
			END IF;

			v_negocios := array_remove(
				ARRAY(SELECT id FROM public.negocios WHERE usuario_dono_id = p_user_id) || p_negocio_id,
				NULL
			);

			PERFORM set_config('app.audit_anonimizando', 'on', true);
			UPDATE public.audit_logs SET
				user_id = CASE WHEN user_id = p_user_id THEN NULL ELSE user_id END,
				negocio_id = CASE WHEN negocio_id = ANY(v_negocios) THEN NULL ELSE negocio_id END
			WHERE user_id = p_user_id OR negocio_id = ANY(v_negocios);
			GET DIAGNOSTICS v_count = ROW_COUNT;
			PERFORM set_config('app.audit_anonimizando', 'off', true);

			RETURN v_count;
		END;
		$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

		-- Privileges for every table and function of the chain, explicit (does not depend on the platform defaults).
		-- Only service_role (the backend) gets access; audit_logs is append-only (SELECT/INSERT). RLS has no policies on purpose.
		DO $$
		DECLARE
			r record;
		BEGIN
			FOR r IN
				SELECT c.oid::regclass AS tbl, c.relname
				FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
				WHERE n.nspname = 'public' AND c.relkind = 'r'
			LOOP
				EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, anon, authenticated, service_role', r.tbl);
				IF r.relname LIKE 'knex\\_%' THEN CONTINUE; END IF;
				EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', r.tbl);
				IF r.relname = 'audit_logs' THEN
					EXECUTE format('GRANT SELECT, INSERT ON TABLE %s TO service_role', r.tbl);
				ELSE
					EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %s TO service_role', r.tbl);
				END IF;
			END LOOP;

			FOR r IN
				SELECT p.oid::regprocedure AS fn
				FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
				WHERE n.nspname = 'public'
					AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
			LOOP
				EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.fn);
				EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.fn);
			END LOOP;
		END $$;
	`);
};

exports.down = async function (knex) {
	await knex.raw(`
		DROP TRIGGER IF EXISTS trg_prevent_audit_log_tampering ON public.audit_logs;
		DROP FUNCTION IF EXISTS public.anonimizar_titular_audit_logs(uuid, uuid);
		DROP FUNCTION IF EXISTS public.prevent_audit_log_tampering();
	`);
};
