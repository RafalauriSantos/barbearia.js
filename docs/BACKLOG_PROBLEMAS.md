# Backlog de problemas atuais

Levantamento feito em dezembro de 2026, depois da recuperação do cadastro, login e redefinição de senha.

Prioridade: **Alta** (afeta usuários ou dados), **Média** (risco ou dívida que precisa de ação), **Baixa** (melhoria).

## Segurança

| # | Prioridade | Problema | Próximo passo |
|---|---|---|---|
| S1 | Alta | O antibot (Turnstile) está **desligado**. Cadastro, login e redefinição não têm proteção contra robôs. | Decidir quando religar. Para religar: colocar `TURNSTILE_SECRET_KEY` no Worker e `VITE_TURNSTILE_SITE_KEY` no `frontend/.env.production`, depois publicar. |
| S2 | Média | A chave secreta do Turnstile passou por comandos do terminal durante a sessão. | Gerar uma chave nova no painel do Turnstile ao religar o antibot. |
| S3 | Média | A mesma chave do Brevo é usada pela barbearia e pelo projeto meu comércio. | Criar uma chave separada para cada projeto. |
| S4 | Média | O servidor aceita pedidos sem verificação quando o segredo não existe (usa a chave de teste da Cloudflare). | Trocar por um sinal explícito de "antibot desligado" em vez de depender da ausência do segredo. |

## Bugs e falhas de funcionamento

| # | Prioridade | Problema | Próximo passo |
|---|---|---|---|
| B1 | Alta | O login mostra "Erro de conexão" em algumas condições (cache antigo do navegador ou versão antiga do site). | Testar em janela anônima. Se persistir, capturar a requisição que falha. |
| B2 | Média | A redefinição de senha não foi testada no navegador depois da troca para React Router v7. | Rodar o fluxo completo nas telas de login, rotas protegidas e redefinição. |
| B3 | Baixa | O e-mail de envio usa um Gmail pessoal (`EMAIL_FROM`). | Verificar um domínio próprio no Brevo e trocar o remetente. |
| B4 | Alta | **Corrigido (PR #51):** no Android, um toque na linha da agenda desfazia a expansão (eventos de mouse de compatibilidade alternavam o estado duas vezes). | Feito. Confirmar no site publicado com `e2e-prod/write/toque-android-linha.spec.js`. |
| B5 | Alta | **Corrigido (PR #51):** com o armazenamento do navegador bloqueado, a página de login quebrava inteira. | Feito. Teste em `e2e-prod/read/armazenamento-bloqueado.spec.js`. |
| B6 | Média | Ao trocar rápido de dia ou de barbeiro, uma resposta antiga pode sobrescrever a atual (corrida no `reload` da Agenda). | Descartar respostas de dia ou barbeiro antigos. Cobrir com teste de navegador. |
| B7 | Média | Duas abas do sistema podem mostrar dados diferentes: o cache do `store` grava no `localStorage` mas não escuta o evento `storage`. | Ouvir o evento `storage` ou revalidar ao focar a aba. |
| B8 | Média | A permissão de escolher barbeiro (`canChooseBarber`) está fixa em `false` na tela principal. | Confirmar a regra de negócio com o dono e ligar a permissão corretamente. |

## Testes

| # | Prioridade | Problema | Próximo passo |
|---|---|---|---|
| T1 | Alta | Parcialmente feito na fase 1: `npm test` agora só roda contra o Supabase local (trava `assertLocalOnly`; `worker-runtime.test.js` não usa mais a URL de produção). Falta fechar o resto da suíte sem mock (fase 2). Antes, os testes do backend apontavam para o Supabase de produção. | Criar um projeto Supabase separado para testes e apontar o `.env` de teste para ele. |
| T2 | Alta | O `npm test` do backend teve 1 falha (timeout do login) quando o banco estava pausado. Não foi rodado depois que o banco voltou. | Rodar de novo contra o banco de teste (T1). |
| T3 | Média | Os testes E2E antigos (`frontend/e2e/`) usam respostas simuladas da API, então não provam o funcionamento real. | Migrar os fluxos críticos para o teste ao vivo contra o ambiente local (fases 2 e 3). |
| T4 | Média | O teste de antibot em `e2e-prod/read/live-site.spec.js` vai falhar enquanto o antibot estiver desligado em produção. Roda só por `npm run test:prod:read` (feito, fase 1; sem `test.skip`). | Ligar a flag de verificação em produção ou aceitar a falha desse comando manual. |
| T5 | Baixa | Os testes de conta e de e-mail (`e2e-prod/write/`) criam dados reais. Rodam só por `npm run test:prod:write`, com `ALLOW_PROD_TESTS=1`, `E2E_ALLOW_WRITES=1` e credenciais (feito, fase 1). | Manter assim; nunca no CI. |

## Código

| # | Prioridade | Problema | Próximo passo |
|---|---|---|---|
| C1 | Média | Código misturado entre CommonJS (`module.exports`) e ES modules, com avisos no build do Wrangler. Funciona, mas é frágil. | Padronizar os módulos do backend para ES modules. |
| C2 | Média | Tipos adicionados como `any` para zerar o typecheck do backend. Eles escondem erros de verdade. | Substituir os `any` por tipos reais, arquivo por arquivo. |
| C3 | Baixa | Endereço do Worker escrito em vários arquivos (`.env.production`, `index.html`, `vite.config.ts`). | Centralizar em uma variável só. |
| C4 | Baixa | `npm ci` avisa que scripts de instalação do `workerd` não foram aprovados. | Revisar com `npm approve-scripts` e aprovar só o necessário. |
| C5 | Alta | **Concluído.** A tela principal `AppPage.tsx` tinha 1216 linhas, 25 `useState` e 11 `useRef`. Agora tem 233 linhas, 2 `useState` e nenhum `useRef`. A lógica foi para hooks em `frontend/src/hooks/agenda/` e componentes em `frontend/src/components/agenda/`. | Feito em 8 PRs (#54, #56 a #61 e o passo 0 em #53). Spec em `.dev-team/spec-refatoracao-apppage.md`. |
| C6 | Média | `lib/store.ts` (1228 linhas) concentra o cache global do app num arquivo só. | Spec própria depois da refatoração da tela principal. |
| C7 | Média | `SettingsPage.tsx` (1142 linhas) e `ClientsPage.tsx` (1044 linhas) também concentram muita responsabilidade. | Mesma abordagem da tela principal, tela por tela. |
| C8 | Baixa | `components/AppointmentRow.tsx` não é importado em lugar nenhum (código morto). | Apagar em PR separado, com aprovação. |
| C9 | Baixa | `getAppointmentSummary` está duplicada em `AppPage.tsx` e `AppointmentsList.tsx`, e o cálculo de taxa aparece duas vezes na tela principal. | Um único lugar para cada cálculo, dentro da refatoração. |

## Dependências

| # | Prioridade | Problema | Próximo passo |
|---|---|---|---|
| D1 | Média | 10 PRs do Dependabot abertos, incluindo mudanças grandes (Tailwind 3 → 4, ESLint 9 → 10, jsdom 20 → 30). | Revisar um por um, depois que os testes estiverem confiáveis (T1). |
| D2 | Média | A troca do React Router para a v7 foi testada só com build e testes unitários. | Ver B2. |

## Infraestrutura e publicação

| # | Prioridade | Problema | Próximo passo |
|---|---|---|---|
| I1 | Alta | O Supabase gratuito pausa projetos sem uso. Já aconteceu, e o site ficou fora do ar. | Decidir entre plano pago ou um ping periódico. |
| I2 | Alta | As mudanças estão só no computador. Sete arquivos e os locks de dependência não foram commitados. | Criar uma branch nova a partir da `main` e commitar em partes: auditoria, correções de código, testes, documentação. |
| I3 | Média | A branch atual é `fix/supabase-url-novo-projeto`, não a `main`. | Ver I2. |
| I4 | Média | O Worker fica no subdomínio `mynder.workers.dev`, que é o da conta compartilhada com outros projetos. | Decidir entre um domínio próprio ou uma conta separada. |
| I5 | Média | A publicação do Pages demorou a aparecer no endereço principal. | Confirmar a troca de versão depois de cada publicação. |
| I6 | Baixa | O roadmap tem seções contraditórias (Vercel/Render nas linhas 62 a 95 e Cloudflare nas linhas 543 e 544). | Corrigir o documento para refletir a infraestrutura atual. |

## Limpeza

| # | Prioridade | Problema | Próximo passo |
|---|---|---|---|
| L1 | Média | Existe uma conta de teste no banco de produção (`rafa69lauri@gmail.com`). | Decidir se mantém ou apaga. |
| L2 | Média | O arquivo `scratchpad\e2e-password.txt` guarda a senha da conta de teste. | Apagar depois da decisão sobre L1. |
| L3 | Baixa | A pasta `frontend/dist` mantém arquivos de builds antigos. | Limpar a pasta antes de cada build. |

## Achados da preparação dos testes reais (dezembro de 2026)

| # | Prioridade | Problema | Próximo passo |
|---|---|---|---|
| T6 | Alta | Feito na fase 1 (sem mudar migração). A cadeia de 21 migrações já roda do zero (as duas que recriavam tabelas usam `createTableIfNotExists`); o diagnóstico antigo estava desatualizado. `migrations-chain.test.js` prova, em banco descartável: cadeia do zero, segunda execução sem efeito e banco já registrado sem mudança. O `schema.sql` NÃO é o schema final (22 tabelas e 12 funções só com a cadeia); a referência é `backend/test/support/schema-after-chain.snapshot.json`. | Manter o snapshot revisado quando uma migração nova entrar (`npm run db:test:snapshot`). |
| T7 | Alta | Feito na fase 1. `npm test` usa `scripts/run-tests.js`, que roda todos os `*.test.*` e falha se algum não rodar, pular ou não imprimir resumo. | Nenhum. |
| T8 | Alta | 19 dos 30 arquivos de teste do backend substituem módulos com `require.cache` (isso é mock). Só 11 usam a aplicação real. | Reescrever contra o banco local, com dados criados de verdade (usuários, barbearias, serviços). |
| T9 | Média | Feito (commit `0b7bc5e`). A causa não era usuário inexistente: o teste fixava um `JWT_SECRET` diferente do configurado. Hoje 36 de 36. As fixtures reais (`test/support/fixtures.js`) estão prontas e provadas; entram nos testes quando os mocks saírem (fase 2). | Fase 2. |
| T10 | Média | Feito na fase 1. A causa: o teste calculava o hash do código com `sha256`, e o `authService` usa `pbkdf2Sync`. Só a preparação do teste mudou; asserções intactas. | Nenhum. |
| T11 | Média | O frontend tem 16 arquivos de teste com `vi.mock`/`vi.fn`. | Substituir por testes no navegador contra o ambiente local. |
| T12 | Alta | Num Supabase local novo, `service_role` não tem acesso às tabelas de `public` (a imagem atual não cria privilégios padrão). O login real devolvia 500 (`permission denied for table usuarios`). Produção funciona hoje, então lá o acesso existe; a causa da diferença não foi verificada. `npm run db:test:migrate` concede o acesso só no banco local. | Decidir se o projeto passa a conceder `service_role` em migração (afeta produção; precisa de revisão) para não depender do padrão da plataforma. |
| T13 | Média | Testes antigos (fase 2 os reescreve) gravam em `audit_logs` do banco local (cerca de 18 linhas por `npm test`), e `audit_logs` não aceita DELETE. O critério 17 (sem resíduo) só fecha quando esses testes saírem do mock. | Fase 2. |
| T14 | Baixa | `npm run migrate` e `npm start` não funcionam em `node` puro (`knexfile.js` e `start` carregam arquivos `.ts`); só funcionam sob `tsx`, como o CI faz. Os comandos `db:test:*` não dependem do `knexfile.js`. | Decidir se vale corrigir; fora do escopo dos testes. |
| T15 | Baixa | 12 arquivos de teste usam `process.env.SUPABASE_URL \|\| "http://localhost"`, e `authService.ts` (`wrapRepo`) devolve funções falsas quando o repositório não tem o método. | Fase 2. |
