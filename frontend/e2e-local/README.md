# Suíte local da tela Agenda (navegador real)

Trava o comportamento atual da Agenda antes da refatoração do `AppPage.tsx`. Roda no Chromium (desktop e Pixel 7)
contra o front end (Vite), o back end e o Supabase, todos locais. Sem mock e sem teste pulado.

## Pré-requisitos

- Docker com o Supabase local no ar (portas 55321 e 55322), migrações aplicadas: `npm --prefix backend run db:test:check`.
- `backend/.env.test` (ignorado pelo Git) apontando para o Supabase local.
- Portas 3000, 4000 e 5173 livres. A suíte nunca reaproveita um servidor que já esteja nelas.

## Rodar

```
cd frontend
npm run test:e2e:local
```

O próprio comando sobe o back end (`e2e-local/support/start-backend.js`) e o Vite, e derruba os dois no fim.

## Segurança

- Se `VITE_API_URL` não for `localhost`/`127.0.0.1`, o comando aborta antes de subir servidor ou abrir página.
- O back end só sobe se `DATABASE_URL` e `SUPABASE_URL` forem locais (mesma trava da suíte do back end).
- O back end sobe com cwd fora de `backend/`, então `backend/.env` (que pode apontar para fora) nunca é lido.
- Chaves de e-mail, Sentry e Turnstile ficam em branco.

## Dados

Cada teste cria o próprio usuário, barbearia, barbeiros, serviços, produtos e atendimentos (fixtures do back end e a
API local, com login real) e apaga tudo no fim, conferindo que não sobrou resíduo.

## Cenários

1. Abre na agenda de hoje, com o caixa do dia.
2. Dia anterior e próximo.
3. Barbeiros (admin, não admin, admin sozinho).
4. Arrastar para a direita: folha de recebimento.
5. Arrastar para a esquerda: fiado, falha e "Tentar novamente".
6. Toque do Android: linha expandida e painel de itens.
7. Painel de itens: adicionar, quantidade, remover, total, salvar, remover atendimento.
8. "+ Cliente", admin sem agenda, detalhes.
9. Recarregar (cache) e troca de usuário.
10. Catálogo e formas de pagamento só depois da agenda carregar.

Cada teste anexa ao resultado a lista de pedidos reais à API (método, caminho e corpo) como `pedidos-a-api`.
