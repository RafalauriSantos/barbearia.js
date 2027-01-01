// Aceite do PR 1 (schema genérico): vocabulário, privilégios, RLS, search_path, contrato do payload e audit_logs.
// Tudo em banco descartável local; as escritas ficam em transação que sempre sofre ROLLBACK.
const t = require("tap");
const fs = require("fs");
const path = require("path");
const { loadTestEnv, assertLocalOnly } = require("./support/local-guard");

loadTestEnv();
assertLocalOnly();

const { withDisposableDb, MIGRATIONS_DIR } = require("./support/disposable-db");

t.setTimeout(240000);

const DB_DIR = path.join(__dirname, "..", "db");
const OLD_TERM = /barbe|corte/i;
// Funções do schema public criadas pela cadeia (as de extensão, como pgcrypto, ficam de fora).
const OWN_FUNCTIONS = `FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
	WHERE n.nspname = 'public' AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')`;

class Rollback extends Error {}

// Roda fn numa transação que sempre sofre ROLLBACK.
async function inTx(knex, fn) {
	await knex
		.transaction(async (trx) => {
			await fn(trx);
			throw new Rollback();
		})
		.catch((err) => {
			if (!(err instanceof Rollback)) throw err;
		});
}

// Devolve a mensagem de erro do SQL (ou null se passou), numa transação própria e como o papel dado.
async function sqlError(knex, role, sql) {
	try {
		await inTx(knex, async (trx) => {
			if (role) await trx.raw(`SET LOCAL ROLE ${role}`);
			await trx.raw(sql);
		});
		return null;
	} catch (err) {
		return err.message;
	}
}

// Mesmo, dentro de um savepoint de uma transação já aberta (o erro não aborta a transação externa).
async function spError(trx, sql) {
	try {
		await trx.transaction((sp) => sp.raw(sql));
		return null;
	} catch (err) {
		return err.message;
	}
}

async function rows(knex, sql) {
	return (await knex.raw(sql)).rows;
}

// O Supabase concede tudo a anon/authenticated/service_role em objetos novos de public (default privileges). Um banco
// descartável não tem isso; o segundo cenário reproduz o projeto real e prova que os REVOKEs da cadeia valem contra ele.
const SUPABASE_DEFAULTS = `
	ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
	ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;`;

for (const [cenario, antes] of [["sem default privileges", ""], ["com default privileges do Supabase", SUPABASE_DEFAULTS]]) {
	t.test(`schema genérico no banco descartável (${cenario})`, async (t) => {
		await withDisposableDb(async (knex) => {
			if (antes) await knex.raw(antes);
			await knex.migrate.latest();

			await t.test("1. cadeia em banco vazio: 22 tabelas e nenhum termo antigo no catálogo, nas migrations e no schema.sql", async (t) => {
				const tables = (await rows(knex, "SELECT table_name AS v FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'knex\\_%'")).map((r) => r.v);
				t.equal(tables.length, 22);

				const catalog = [
					...(await rows(knex, "SELECT table_name || '.' || column_name || ' ' || COALESCE(column_default, '') AS v FROM information_schema.columns WHERE table_schema = 'public' AND table_name NOT LIKE 'knex\\_%'")),
					...(await rows(knex, "SELECT indexdef AS v FROM pg_indexes WHERE schemaname = 'public' AND tablename NOT LIKE 'knex\\_%'")),
					...(await rows(knex, "SELECT c.conrelid::regclass::text || ' ' || c.conname || ' ' || pg_get_constraintdef(c.oid) AS v FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = 'public' AND c.conrelid::regclass::text NOT LIKE 'knex\\_%'")),
					...(await rows(knex, `SELECT p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') ' || p.prosrc AS v ${OWN_FUNCTIONS}`)),
					...(await rows(knex, "SELECT pg_get_triggerdef(t.oid) AS v FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND NOT t.tgisinternal")),
				].map((r) => r.v);
				t.same([...tables, ...catalog].filter((v) => OLD_TERM.test(v)), [], "catálogo sem barbe*/corte*");

				// Exceções aprovadas: o prefixo técnico do banco descartável (disposable-db.js) e os NOMES dos arquivos de migration (decisão 11).
				const files = [path.join(DB_DIR, "schema.sql"), ...fs.readdirSync(MIGRATIONS_DIR).map((f) => path.join(MIGRATIONS_DIR, f))];
				t.same(files.filter((f) => OLD_TERM.test(fs.readFileSync(f, "utf8"))).map((f) => path.basename(f)), [], "conteúdo de schema.sql e migrations sem barbe*/corte*");

				t.same(await rows(knex, "SELECT 1 FROM information_schema.columns WHERE table_name = 'negocios' AND column_name = 'termos' AND data_type = 'jsonb' AND is_nullable = 'NO' AND column_default LIKE '''{}''%'"), [{ "?column?": 1 }], "negocios.termos jsonb NOT NULL DEFAULT '{}'");
				t.same((await rows(knex, "SELECT column_default AS v FROM information_schema.columns WHERE table_name = 'profissionais' AND column_name = 'cargo'"))[0].v, "'profissional'::character varying");
			});

			await t.test("2. anon e authenticated sem acesso; service_role com SELECT/INSERT nas 22 tabelas", async (t) => {
				for (const role of ["anon", "authenticated"]) {
					t.match(await sqlError(knex, role, "SELECT count(*) FROM usuarios"), /permission denied/, `${role} não lê usuarios`);
					t.match(await sqlError(knex, role, "SELECT count(*) FROM audit_logs"), /permission denied/, `${role} não lê audit_logs`);
				}
				// Não chama a função como anon: na imagem local do Supabase (Postgres 17.6) qualquer "permission denied for function" derruba o servidor (SIGSEGV).
				const canExecute = async (role, fn) => (await rows(knex, `SELECT has_function_privilege('${role}', '${fn}', 'EXECUTE') AS ok`))[0].ok;
				t.equal(await canExecute("anon", "public.registrar_falha_login_usuario(varchar, int, int)"), false, "anon não executa registrar_falha_login_usuario (permission denied)");
				t.equal(await canExecute("authenticated", "public.registrar_falha_login_usuario(varchar, int, int)"), false, "authenticated não executa registrar_falha_login_usuario");
				t.equal(await canExecute("service_role", "public.registrar_falha_login_usuario(varchar, int, int)"), true, "service_role executa registrar_falha_login_usuario");

				const tables = (await rows(knex, "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'knex\\_%'")).map((r) => r.t);
				for (const table of tables) {
					t.equal(await sqlError(knex, "service_role", `SELECT count(*) FROM public."${table}"`), null, `service_role lê ${table}`);
					const [{ ok }] = await rows(knex, `SELECT has_table_privilege('service_role', 'public.${table}', 'INSERT') AS ok`);
					t.ok(ok, `service_role insere em ${table}`);
				}
				t.equal(await sqlError(knex, "service_role", "INSERT INTO usuarios (nome, email, senha_hash) VALUES ('t', 't@fixtures.invalid', 'x')"), null, "INSERT real em usuarios");
				t.equal(await sqlError(knex, "service_role", "INSERT INTO audit_logs (action, resource_type) VALUES ('a', 'r')"), null, "INSERT real em audit_logs");
				t.match(await sqlError(knex, "service_role", "UPDATE audit_logs SET action = 'x'"), /permission denied/, "service_role não altera audit_logs");
				t.match(await sqlError(knex, "service_role", "DELETE FROM audit_logs"), /permission denied/, "service_role não apaga audit_logs");
			});

			await t.test("3. 0 tabelas sem RLS, 0 funções executáveis por PUBLIC/anon/authenticated, 0 SECURITY DEFINER sem search_path", async (t) => {
				t.same(await rows(knex, "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity AND c.relname NOT LIKE 'knex\\_%'"), [], "tabelas sem RLS");

				t.same(await rows(knex, "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND (has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE'))"), [], "nenhuma tabela (nem knex_migrations) acessível a anon/authenticated");
				const [{ n }] = await rows(knex, `SELECT count(*)::int AS n ${OWN_FUNCTIONS}`);
				t.ok(n >= 13, `a cadeia cria funções (${n})`);
				t.same(
					await rows(knex, `SELECT p.oid::regprocedure::text AS f ${OWN_FUNCTIONS}
						AND (has_function_privilege('anon', p.oid, 'EXECUTE')
							OR has_function_privilege('authenticated', p.oid, 'EXECUTE')
							OR EXISTS (SELECT 1 FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'))`),
					[],
					"funções executáveis por PUBLIC/anon/authenticated",
				);
				t.same(
					await rows(knex, `SELECT p.oid::regprocedure::text AS f ${OWN_FUNCTIONS}
						AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')`),
					[],
					"service_role executa todas",
				);
				const secdef = await rows(knex, `SELECT p.proname AS f, p.proconfig ${OWN_FUNCTIONS} AND p.prosecdef`);
				t.ok(secdef.length >= 8, `há SECURITY DEFINER (${secdef.length})`);
				t.same(secdef.filter((r) => !(r.proconfig || []).some((c) => c.startsWith("search_path="))).map((r) => r.f), [], "SECURITY DEFINER sem search_path fixo");
			});

			// VERMELHO POR DESENHO ATÉ O PR 2: o repositório ainda monta o payload com os nomes antigos. Não enfraquecer.
			await t.test("4. CONTRATO (vermelho até o PR 2): chaves do appointmentsRepository = as 17 que salvar_agendamento_atomico lê", async (t) => {
				const [{ prosrc }] = await rows(knex, "SELECT prosrc FROM pg_proc WHERE proname = 'salvar_agendamento_atomico'");
				const sqlKeys = new Set([...prosrc.matchAll(/p_agendamento->>'([a-z_]+)'|jsonb_exists\(p_agendamento, '([a-z_]+)'\)/g)].map((m) => m[1] || m[2]));

				const source = fs.readFileSync(path.join(__dirname, "..", "src", "repositories", "appointmentsRepository.ts"), "utf8");
				const toDb = source.slice(source.indexOf("function toAppointmentDatabase"), source.indexOf("function toAtomicItems"));
				const createFn = source.slice(source.indexOf("export async function create("), source.indexOf("export async function update("));
				const updateFn = source.slice(source.indexOf("export async function update("), source.indexOf("export async function remove("));
				// Chaves de objeto (`chave:` ou atalho `chave,`), sem as chamadas `...toAppointmentDatabase(...)` que têm argumentos próprios.
				const keysOf = (code) => [...code.replace(/\.\.\.toAppointmentDatabase\([^)]*\)/g, "").matchAll(/(?:^|[\s{,])([a-z_]+)\s*(?::(?!:)|,\s*$)/gm)].map((m) => m[1]);
				const after = (code, start, end) => code.slice(code.indexOf(start) + start.length, code.indexOf(end));
				const repoKeys = new Set([
					...keysOf(toDb.slice(toDb.indexOf("return {"))),
					...keysOf(after(createFn, "const appointment = {", "const appointmentId")),
					...keysOf(after(updateFn, "appointment: {", "services: servicesProvided")),
				]);

				t.equal(sqlKeys.size, 17, "a função lê 17 chaves");
				t.equal(repoKeys.size, 17, "o repositório monta 17 chaves");
				t.same([...repoKeys].sort(), [...sqlKeys].sort(), "mesmas chaves");
			});

			await t.test("5. audit_logs: DELETE de usuário e de negócio só passa pela anonimização controlada", async (t) => {
				async function seed(trx) {
					const insertUser = async (nome) => (await trx.raw("INSERT INTO usuarios (nome, email, senha_hash) VALUES (?, ?, 'x') RETURNING id", [nome, `${nome}@fixtures.invalid`])).rows[0].id;
					const ownerId = await insertUser("dono");
					const otherId = await insertUser("outro");
					const negocioId = (await trx.raw("INSERT INTO negocios (nome, usuario_dono_id) VALUES ('Negocio', ?) RETURNING id", [ownerId])).rows[0].id;
					await trx.raw("INSERT INTO audit_logs (user_id, negocio_id, action, resource_type) VALUES (?, ?, 'login', 'auth'), (?, ?, 'update', 'servico'), (?, ?, 'update', 'servico')", [ownerId, negocioId, ownerId, negocioId, otherId, negocioId]);
					return { ownerId, otherId, negocioId };
				}
				const asService = async (trx, sql, params) => {
					await trx.raw("SET LOCAL ROLE service_role");
					try {
						return (await trx.raw(sql, params)).rows;
					} finally {
						await trx.raw("RESET ROLE");
					}
				};

				await inTx(knex, async (trx) => {
					const { ownerId, otherId, negocioId } = await seed(trx);
					t.match(await spError(trx, `DELETE FROM usuarios WHERE id = '${ownerId}'`), /Audit logs are immutable/, "DELETE de usuário com logs é barrado");
					t.match(await spError(trx, `DELETE FROM negocios WHERE id = '${negocioId}'`), /Audit logs are immutable/, "DELETE de negócio com logs é barrado");

					// Só o usuário: os negócios dele (e os logs de outros atores neles) entram na anonimização.
					const [{ n }] = await asService(trx, "SELECT public.anonimizar_titular_audit_logs(?, NULL) AS n", [ownerId]);
					t.equal(n, 3, "anonimizou os 3 logs (2 do dono, 1 de outro ator no negócio do dono)");
					t.same((await trx.raw("SELECT action, user_id = ? AS do_outro, negocio_id FROM audit_logs ORDER BY action, user_id NULLS FIRST", [otherId])).rows, [
						{ action: "login", do_outro: null, negocio_id: null },
						{ action: "update", do_outro: null, negocio_id: null },
						{ action: "update", do_outro: true, negocio_id: null },
					], "logs ficam; o dono some, o outro ator continua");

					t.equal(await spError(trx, `DELETE FROM usuarios WHERE id = '${ownerId}'`), null, "DELETE do dono depois de anonimizar");
					t.equal((await trx.raw("SELECT count(*)::int AS n FROM negocios WHERE id = ?", [negocioId])).rows[0].n, 0, "o negócio saiu junto (CASCADE)");
					t.equal((await trx.raw("SELECT count(*)::int AS n FROM audit_logs")).rows[0].n, 3, "os logs continuam");
				});

				await inTx(knex, async (trx) => {
					const { negocioId } = await seed(trx);
					await asService(trx, "SELECT public.anonimizar_titular_audit_logs(NULL, ?)", [negocioId]);
					t.equal(await spError(trx, `DELETE FROM negocios WHERE id = '${negocioId}'`), null, "DELETE de negócio depois de anonimizar");
					t.equal((await trx.raw("SELECT count(*)::int AS n FROM audit_logs WHERE user_id IS NOT NULL")).rows[0].n, 3, "só o negocio_id foi zerado");
				});

				await inTx(knex, async (trx) => {
					await seed(trx);
					t.match(await spError(trx, "UPDATE audit_logs SET action = 'x'"), /Audit logs are immutable/, "UPDATE direto continua barrado");
					t.match(await spError(trx, "DELETE FROM audit_logs"), /Audit logs are immutable/, "DELETE direto continua barrado");
					// Mesmo com a variável de sessão ligada, só user_id/negocio_id podem ir para NULL.
					await trx.raw("SELECT set_config('app.audit_anonimizando', 'on', true)");
					t.match(await spError(trx, "UPDATE audit_logs SET action = 'x'"), /Audit logs are immutable/, "variável ligada não libera outras colunas");
					t.match(await spError(trx, "UPDATE audit_logs SET user_id = gen_random_uuid()"), /Audit logs are immutable|violates foreign key/, "variável ligada não troca user_id por outro valor");
					t.match(await spError(trx, "DELETE FROM audit_logs"), /Audit logs are immutable/, "variável ligada não libera DELETE");
				});

				for (const role of ["anon", "authenticated"]) {
					const [{ ok }] = await rows(knex, `SELECT has_function_privilege('${role}', 'public.anonimizar_titular_audit_logs(uuid, uuid)', 'EXECUTE') AS ok`);
					t.equal(ok, false, `${role} não anonimiza`);
				}
				t.match(await sqlError(knex, "service_role", "SELECT public.anonimizar_titular_audit_logs(NULL, NULL)"), /ANONIMIZACAO_TITULAR_REQUIRED/, "exige ao menos um titular");
			});

			await t.test("6. funções e trigger usam os nomes novos em execução (plpgsql só valida o corpo ao executar), como service_role", async (t) => {
				await inTx(knex, async (trx) => {
					const one = async (sql, params) => (await trx.raw(sql, params)).rows[0];
					const { id: userId } = await one("INSERT INTO usuarios (nome, email, senha_hash) VALUES ('Dono', 'dono6@fixtures.invalid', 'x') RETURNING id");
					const { id: negocioId } = await one("INSERT INTO negocios (nome, usuario_dono_id) VALUES ('Negocio', ?) RETURNING id", [userId]);
					t.equal((await one("SELECT count(*)::int AS n FROM formas_pagamento WHERE negocio_id = ?", [negocioId])).n, 6, "trigger cria as 6 formas de pagamento padrão do negócio");
					const { id: profissionalId } = await one("INSERT INTO profissionais (negocio_id, nome) VALUES (?, 'Prof') RETURNING id", [negocioId]);
					t.equal((await one("SELECT cargo FROM profissionais WHERE id = ?", [profissionalId])).cargo, "profissional", "cargo padrão");
					const { id: servicoId } = await one("INSERT INTO servicos (negocio_id, nome, preco) VALUES (?, 'Servico', 50) RETURNING id", [negocioId]);
					const { id: produtoId } = await one("INSERT INTO produtos (negocio_id, nome, preco, tipo_compra, custo, fornecedor, quantidade_estoque) VALUES (?, 'Produto', 20, 'consignado', 8, 'Forn', 5) RETURNING id", [negocioId]);
					const { id: pixId } = await one("SELECT id FROM formas_pagamento WHERE negocio_id = ? AND codigo = 'pix'", [negocioId]);
					const { id: clienteId } = await one("INSERT INTO clientes (negocio_id, profissional_id, nome) VALUES (?, ?, 'Cliente') RETURNING id", [negocioId, profissionalId]);
					t.equal((await one("SELECT pacote_total_usos AS n FROM clientes WHERE id = ?", [clienteId])).n, 4, "pacote_total_usos padrão");

					await trx.raw("SET LOCAL ROLE service_role");
					const payload = { negocio_id: negocioId, profissional_id: profissionalId, cliente_id: clienteId, cliente_nome: "Cliente", data: "2030-01-10", hora: "10:00", valor_manual: 70, total: 70, status_pagamento: "pago", forma_pagamento_id: pixId, valor_liquido: 70, data_pagamento: "2030-01-10", observacoes: "obs" };
					const { id: agendamentoId } = await one("SELECT public.salvar_agendamento_atomico(?::jsonb, ?::jsonb, ?::jsonb, ?) AS id", [JSON.stringify(payload), JSON.stringify([{ id: servicoId, quantity: 1 }]), JSON.stringify([{ id: produtoId, quantity: 2 }]), userId]);
					t.ok(agendamentoId, "criou o agendamento");
					t.equal((await one("SELECT quantidade_estoque AS n FROM produtos WHERE id = ?", [produtoId])).n, 3, "baixou o estoque");
					const conta = await one("SELECT id, valor::float AS valor, profissional_id FROM contas_pagar_fornecedores WHERE agendamento_id = ?", [agendamentoId]);
					t.same([conta.valor, conta.profissional_id], [16, profissionalId], "gerou a conta do fornecedor consignado");

					const { id: despesaId } = await one("SELECT public.baixar_conta_fornecedor(?, ?, '2030-01-11') AS id", [conta.id, negocioId]);
					t.equal((await one("SELECT negocio_id FROM despesas WHERE id = ?", [despesaId])).negocio_id, negocioId, "baixar_conta_fornecedor grava a despesa no negócio");

					await trx.raw("SELECT public.salvar_agendamento_atomico(?::jsonb)", [JSON.stringify({ id: agendamentoId, negocio_id: negocioId, profissional_id: profissionalId, status_pagamento: "fiado", hora: "11:00", valor_manual: 70, total: 70 })]);
					t.same(await one("SELECT hora::text AS hora, status_pagamento FROM agendamentos WHERE id = ?", [agendamentoId]), { hora: "11:00:00", status_pagamento: "fiado" }, "update lê hora e status_pagamento");
					t.equal((await one("SELECT profissional_id FROM contas_receber WHERE agendamento_id = ?", [agendamentoId])).profissional_id, profissionalId, "fiado gera a conta a receber do profissional");

					await trx.raw("SELECT public.excluir_agendamento_atomico(?, ?)", [agendamentoId, negocioId]);
					t.equal((await one("SELECT quantidade_estoque AS n FROM produtos WHERE id = ?", [produtoId])).n, 5, "excluir devolve o estoque");
					t.equal((await one("SELECT count(*)::int AS n FROM agendamentos WHERE id = ?", [agendamentoId])).n, 0, "excluiu");

					t.match(await sqlError(knex, "service_role", "SELECT public.salvar_agendamento_atomico('{}'::jsonb)"), /NEGOCIO_CONTEXT_REQUIRED/, "sem negocio_id a função recusa");
				});
			});
		});
	});
}
