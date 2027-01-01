-- Schema inicial idempotente para Supabase/PostgreSQL.
-- Pode ser executado mais de uma vez no SQL Editor do Supabase.

BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.usuarios (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    nome varchar NOT NULL,
    email varchar NOT NULL UNIQUE,
    senha_hash varchar NOT NULL,
    email_verificado_em timestamptz,
    token_version integer DEFAULT 1,
    tentativas_login_falhas integer DEFAULT 0,
    bloqueado_ate timestamptz DEFAULT NULL,
    criado_em timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.email_verification_codes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    user_id uuid NOT NULL REFERENCES public.usuarios (id) ON DELETE CASCADE,
    code_hash varchar NOT NULL,
    expira_em timestamptz NOT NULL,
    usado_em timestamptz,
    attempts_count integer DEFAULT 0,
    criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.password_reset_codes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    user_id uuid NOT NULL REFERENCES public.usuarios (id) ON DELETE CASCADE,
    code_hash varchar NOT NULL,
    expira_em timestamptz NOT NULL,
    usado_em timestamptz,
    attempts_count integer DEFAULT 0,
    criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.negocios (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    usuario_dono_id uuid NOT NULL REFERENCES public.usuarios (id) ON DELETE CASCADE,
    nome varchar NOT NULL,
    telefone varchar,
    endereco text,
    horario_abertura time,
    horario_fechamento time,
    duracao_atendimento_min integer NOT NULL DEFAULT 30 CHECK (
        duracao_atendimento_min >= 5
        AND duracao_atendimento_min <= 480
    ),
    intervalo_agenda_min integer NOT NULL DEFAULT 30 CHECK (
        intervalo_agenda_min >= 5
        AND intervalo_agenda_min <= 240
    ),
    termos jsonb NOT NULL DEFAULT '{}',
    criado_em timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profissionais (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    negocio_id uuid NOT NULL REFERENCES public.negocios (id) ON DELETE CASCADE,
    usuario_id uuid REFERENCES public.usuarios (id) ON DELETE SET NULL,
    email varchar,
    nome varchar NOT NULL,
    foto_url text,
    cargo varchar NOT NULL DEFAULT 'profissional',
    comissao_percent numeric(5, 2) NOT NULL DEFAULT 50.00 CHECK (
        comissao_percent >= 0
        AND comissao_percent <= 100
    ),
    ativo boolean NOT NULL DEFAULT true,
    criado_em timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.servicos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    negocio_id uuid NOT NULL REFERENCES public.negocios (id) ON DELETE CASCADE,
    nome varchar NOT NULL,
    preco numeric(10, 2) NOT NULL DEFAULT 0 CHECK (preco >= 0),
    tipo_compra varchar NOT NULL DEFAULT 'avista' CHECK (tipo_compra IN ('avista', 'consignado')),
    custo numeric(10, 2) NOT NULL DEFAULT 0 CHECK (custo >= 0),
    fornecedor varchar,
    comissao_venda_percentual numeric(7, 4) NOT NULL DEFAULT 0 CHECK (
        comissao_venda_percentual >= 0
        AND comissao_venda_percentual <= 100
    ),
    ativo boolean NOT NULL DEFAULT true,
    criado_em timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.produtos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    negocio_id uuid NOT NULL REFERENCES public.negocios (id) ON DELETE CASCADE,
    nome varchar NOT NULL,
    preco numeric(10, 2) NOT NULL DEFAULT 0 CHECK (preco >= 0),
    tipo_compra varchar NOT NULL DEFAULT 'avista' CHECK (tipo_compra IN ('avista', 'consignado')),
    custo numeric(10, 2) NOT NULL DEFAULT 0 CHECK (custo >= 0),
    fornecedor varchar,
    comissao_venda_percentual numeric(7, 4) NOT NULL DEFAULT 0 CHECK (
        comissao_venda_percentual >= 0
        AND comissao_venda_percentual <= 100
    ),
    quantidade_estoque integer NOT NULL DEFAULT 0 CHECK (quantidade_estoque >= 0),
    ativo boolean NOT NULL DEFAULT true,
    criado_em timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.despesas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    negocio_id uuid NOT NULL REFERENCES public.negocios (id) ON DELETE CASCADE,
    descricao varchar NOT NULL,
    valor numeric(10, 2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
    data date NOT NULL,
    criado_em timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.clientes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    negocio_id uuid NOT NULL REFERENCES public.negocios (id) ON DELETE CASCADE,
    profissional_id uuid REFERENCES public.profissionais (id) ON DELETE SET NULL,
    nome varchar NOT NULL,
    telefone varchar,
    observacoes text,
    ativo boolean NOT NULL DEFAULT true,
    intervalo_dias integer NOT NULL DEFAULT 15 CHECK (intervalo_dias > 0),
    pacote_total_usos integer NOT NULL DEFAULT 4 CHECK (pacote_total_usos >= 0),
    criado_em timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cliente_usos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    cliente_id uuid NOT NULL REFERENCES public.clientes (id) ON DELETE CASCADE,
    negocio_id uuid NOT NULL REFERENCES public.negocios (id) ON DELETE CASCADE,
    agendamento_id uuid,
    data date NOT NULL,
    pago boolean NOT NULL DEFAULT false,
    valor numeric(10, 2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
    observacoes text,
    criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lista_espera (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    negocio_id uuid NOT NULL REFERENCES public.negocios (id) ON DELETE CASCADE,
    profissional_id uuid REFERENCES public.profissionais (id) ON DELETE SET NULL,
    nome varchar NOT NULL,
    telefone varchar,
    preferencia varchar,
    observacoes text,
    status varchar NOT NULL DEFAULT 'aguardando' CHECK (
        status IN ('aguardando', 'agendado', 'cancelado')
    ),
    criado_em timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- Catalogo flexivel: voce pode adicionar/renomear formas sem alterar coluna/check.
CREATE TABLE IF NOT EXISTS public.formas_pagamento (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    codigo varchar NOT NULL UNIQUE,
    nome varchar NOT NULL,
    taxa_percentual numeric(7, 4) NOT NULL DEFAULT 0 CHECK (
        taxa_percentual >= 0
        AND taxa_percentual <= 100
    ),
    ativo boolean NOT NULL DEFAULT true,
    ordem integer NOT NULL DEFAULT 100,
    criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.agendamentos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    negocio_id uuid NOT NULL REFERENCES public.negocios (id) ON DELETE CASCADE,
    profissional_id uuid REFERENCES public.profissionais (id) ON DELETE SET NULL,
    cliente_id uuid REFERENCES public.clientes (id) ON DELETE SET NULL,
    cliente_nome varchar NOT NULL,
    data date NOT NULL,
    hora time NOT NULL,
    valor_manual numeric(10, 2) NOT NULL DEFAULT 0 CHECK (valor_manual >= 0),
    total numeric(10, 2) NOT NULL DEFAULT 0 CHECK (total >= 0),
    status_atendimento varchar NOT NULL DEFAULT 'agendado' CHECK (
        status_atendimento IN (
            'agendado',
            'concluido',
            'cancelado'
        )
    ),
    status_pagamento varchar NOT NULL DEFAULT 'pendente' CHECK (
        status_pagamento IN ('pendente', 'pago', 'fiado')
    ),
    forma_pagamento_id uuid REFERENCES public.formas_pagamento (id) ON DELETE SET NULL,
    taxa_pagamento_percentual numeric(7, 4) NOT NULL DEFAULT 0 CHECK (
        taxa_pagamento_percentual >= 0
        AND taxa_pagamento_percentual <= 100
    ),
    taxa_pagamento_valor numeric(10, 2) NOT NULL DEFAULT 0 CHECK (taxa_pagamento_valor >= 0),
    valor_liquido numeric(10, 2) NOT NULL DEFAULT 0 CHECK (valor_liquido >= 0),
    prazo_fiado_data date,
    data_pagamento date,
    observacoes text,
    criado_em timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now(),
    UNIQUE (profissional_id, data, hora)
);

CREATE TABLE IF NOT EXISTS public.contas_receber (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    negocio_id uuid NOT NULL REFERENCES public.negocios (id) ON DELETE CASCADE,
    profissional_id uuid REFERENCES public.profissionais (id) ON DELETE SET NULL,
    cliente_id uuid REFERENCES public.clientes (id) ON DELETE SET NULL,
    agendamento_id uuid REFERENCES public.agendamentos (id) ON DELETE CASCADE,
    nome_cliente varchar NOT NULL,
    descricao varchar NOT NULL,
    observacoes text,
    valor numeric(10, 2) NOT NULL CHECK (valor >= 0),
    data_divida date NOT NULL,
    hora_divida time,
    vencimento_em date,
    status varchar NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'pago', 'cancelado')),
    forma_pagamento_id uuid REFERENCES public.formas_pagamento (id) ON DELETE SET NULL,
    taxa_pagamento_percentual numeric(7, 4) NOT NULL DEFAULT 0,
    taxa_pagamento_valor numeric(10, 2) NOT NULL DEFAULT 0,
    valor_liquido numeric(10, 2) NOT NULL DEFAULT 0,
    data_pagamento date,
    criado_por_usuario_id uuid REFERENCES public.usuarios (id) ON DELETE SET NULL,
    criado_em timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.agendamento_servicos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    agendamento_id uuid NOT NULL REFERENCES public.agendamentos (id) ON DELETE CASCADE,
    servico_id uuid NOT NULL REFERENCES public.servicos (id) ON DELETE RESTRICT,
    nome_servico varchar NOT NULL,
    preco_unitario numeric(10, 2) NOT NULL DEFAULT 0 CHECK (preco_unitario >= 0),
    quantidade integer NOT NULL DEFAULT 1 CHECK (quantidade > 0),
    subtotal numeric(10, 2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    UNIQUE (agendamento_id, servico_id)
);

CREATE TABLE IF NOT EXISTS public.agendamento_produtos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    agendamento_id uuid NOT NULL REFERENCES public.agendamentos (id) ON DELETE CASCADE,
    produto_id uuid NOT NULL REFERENCES public.produtos (id) ON DELETE RESTRICT,
    nome_produto varchar NOT NULL,
    preco_unitario numeric(10, 2) NOT NULL DEFAULT 0 CHECK (preco_unitario >= 0),
    quantidade integer NOT NULL DEFAULT 1 CHECK (quantidade > 0),
    subtotal numeric(10, 2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    tipo_compra varchar NOT NULL DEFAULT 'avista' CHECK (tipo_compra IN ('avista', 'consignado')),
    custo_unitario numeric(10, 2) NOT NULL DEFAULT 0 CHECK (custo_unitario >= 0),
    fornecedor varchar,
    comissao_venda_percentual numeric(7, 4) NOT NULL DEFAULT 0 CHECK (
        comissao_venda_percentual >= 0
        AND comissao_venda_percentual <= 100
    ),
    UNIQUE (agendamento_id, produto_id)
);

CREATE TABLE IF NOT EXISTS public.contas_pagar_fornecedores (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    negocio_id uuid NOT NULL REFERENCES public.negocios (id) ON DELETE CASCADE,
    profissional_id uuid REFERENCES public.profissionais (id) ON DELETE SET NULL,
    agendamento_id uuid REFERENCES public.agendamentos (id) ON DELETE SET NULL,
    produto_id uuid REFERENCES public.produtos (id) ON DELETE SET NULL,
    origem_chave varchar NOT NULL UNIQUE,
    fornecedor varchar NOT NULL,
    descricao varchar NOT NULL,
    valor numeric(10, 2) NOT NULL CHECK (valor >= 0),
    data_origem date NOT NULL,
    status varchar NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'pago', 'cancelado')),
    data_pagamento date,
    despesa_id uuid REFERENCES public.despesas (id) ON DELETE SET NULL,
    criado_em timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.despesas ADD COLUMN IF NOT EXISTS conta_fornecedor_id uuid REFERENCES public.contas_pagar_fornecedores (id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cliente_usos_agendamento_id_foreign') THEN
    ALTER TABLE public.cliente_usos
      ADD CONSTRAINT cliente_usos_agendamento_id_foreign
      FOREIGN KEY (agendamento_id) REFERENCES public.agendamentos(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.convites_profissionais (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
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

-- Preparada para evoluir o app para multiplos pagamentos/parciais sem quebrar agendamentos.
CREATE TABLE IF NOT EXISTS public.pagamentos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    negocio_id uuid NOT NULL REFERENCES public.negocios (id) ON DELETE CASCADE,
    agendamento_id uuid REFERENCES public.agendamentos (id) ON DELETE SET NULL,
    forma_pagamento_id uuid REFERENCES public.formas_pagamento (id) ON DELETE SET NULL,
    valor numeric(10, 2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
    pago_em timestamptz,
    observacoes text,
    criado_em timestamptz NOT NULL DEFAULT now()
);

INSERT INTO
    public.formas_pagamento (codigo, nome, taxa_percentual, ordem)
VALUES ('dinheiro', 'Dinheiro', 0, 20),
    ('pix', 'Pix', 0, 10),
    (
        'cartao_debito',
        'Debito',
        0,
        30
    ),
    (
        'cartao_credito',
        'Credito a vista',
        0,
        40
    ),
    (
        'credito_parcelado',
        'Credito parcelado',
        0,
        50
    ),
    ('fiado', 'Fiado', 0, 60) ON CONFLICT (codigo) DO
UPDATE
SET
    nome = EXCLUDED.nome;

CREATE INDEX IF NOT EXISTS idx_negocios_usuario_dono ON public.negocios (usuario_dono_id);

CREATE INDEX IF NOT EXISTS idx_profissionais_negocio_ativo ON public.profissionais (negocio_id, ativo);

CREATE UNIQUE INDEX IF NOT EXISTS idx_profissionais_usuario_unique ON public.profissionais (usuario_id)
WHERE
    usuario_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profissionais_negocio_usuario ON public.profissionais (negocio_id, usuario_id);

CREATE INDEX IF NOT EXISTS idx_servicos_negocio_ativo ON public.servicos (negocio_id, ativo);

CREATE INDEX IF NOT EXISTS idx_produtos_negocio_ativo ON public.produtos (negocio_id, ativo);

CREATE INDEX IF NOT EXISTS idx_despesas_negocio_data ON public.despesas (negocio_id, data);

CREATE INDEX IF NOT EXISTS idx_clientes_negocio_ativo ON public.clientes (negocio_id, ativo);

CREATE INDEX IF NOT EXISTS idx_clientes_profissional_ativo ON public.clientes (profissional_id, ativo);

CREATE INDEX IF NOT EXISTS idx_cliente_usos_cliente_data ON public.cliente_usos (cliente_id, data DESC);

CREATE INDEX IF NOT EXISTS idx_cliente_usos_negocio_data ON public.cliente_usos (negocio_id, data DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cliente_usos_agendamento_unique ON public.cliente_usos (agendamento_id)
WHERE agendamento_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_lista_espera_negocio_status ON public.lista_espera (negocio_id, status);

CREATE INDEX IF NOT EXISTS idx_lista_espera_profissional_status ON public.lista_espera (profissional_id, status);

CREATE INDEX IF NOT EXISTS idx_agendamentos_negocio_data ON public.agendamentos (negocio_id, data);

CREATE INDEX IF NOT EXISTS idx_agendamentos_profissional_data ON public.agendamentos (profissional_id, data);

CREATE INDEX IF NOT EXISTS idx_agendamentos_cliente ON public.agendamentos (cliente_id);

CREATE INDEX IF NOT EXISTS idx_agendamentos_pagamento_data ON public.agendamentos (negocio_id, data_pagamento);

CREATE INDEX IF NOT EXISTS idx_agendamentos_status_pagamento ON public.agendamentos (
    negocio_id,
    status_pagamento
);

CREATE INDEX IF NOT EXISTS idx_agendamento_servicos_agendamento ON public.agendamento_servicos (agendamento_id);

CREATE INDEX IF NOT EXISTS idx_agendamento_produtos_agendamento ON public.agendamento_produtos (agendamento_id);

CREATE INDEX IF NOT EXISTS idx_convites_profissionais_negocio ON public.convites_profissionais (negocio_id, criado_em);

CREATE INDEX IF NOT EXISTS idx_email_verification_codes_user ON public.email_verification_codes (user_id, expira_em);

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_verification_codes_active ON public.email_verification_codes (user_id)
WHERE
    usado_em IS NULL;

CREATE INDEX IF NOT EXISTS idx_password_reset_codes_user ON public.password_reset_codes (user_id, expira_em);

CREATE UNIQUE INDEX IF NOT EXISTS idx_password_reset_codes_active ON public.password_reset_codes (user_id)
WHERE
    usado_em IS NULL;

CREATE INDEX IF NOT EXISTS idx_convites_profissionais_profissional_status ON public.convites_profissionais (
    profissional_id,
    aceito_em,
    revogado_em,
    expira_em
);

CREATE INDEX IF NOT EXISTS idx_pagamentos_negocio_criado ON public.pagamentos (negocio_id, criado_em);

CREATE INDEX IF NOT EXISTS idx_pagamentos_agendamento ON public.pagamentos (agendamento_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_contas_receber_agendamento_unique ON public.contas_receber (agendamento_id);

CREATE INDEX IF NOT EXISTS idx_contas_receber_loja_status_data ON public.contas_receber (
    negocio_id,
    status,
    data_divida DESC
);

CREATE INDEX IF NOT EXISTS idx_contas_receber_profissional_status ON public.contas_receber (profissional_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_despesas_conta_fornecedor_unique ON public.despesas (conta_fornecedor_id)
WHERE conta_fornecedor_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_contas_pagar_fornecedor_loja_status_data ON public.contas_pagar_fornecedores (
    negocio_id,
    status,
    data_origem DESC
);

CREATE OR REPLACE FUNCTION public.set_atualizado_em()
RETURNS trigger AS $$
BEGIN
  NEW.atualizado_em = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.baixar_conta_fornecedor(
    p_conta_id uuid,
    p_negocio_id uuid,
    p_data_pagamento date
) RETURNS uuid AS $$
DECLARE
  conta public.contas_pagar_fornecedores%ROWTYPE;
  nova_despesa_id uuid;
BEGIN
  SELECT * INTO conta
  FROM public.contas_pagar_fornecedores
  WHERE id = p_conta_id AND negocio_id = p_negocio_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'SUPPLIER_PAYABLE_NOT_FOUND'; END IF;
  IF conta.status = 'pago' THEN RETURN conta.despesa_id; END IF;
  IF conta.status <> 'aberto' THEN RAISE EXCEPTION 'SUPPLIER_PAYABLE_CLOSED'; END IF;

  INSERT INTO public.despesas (
      negocio_id, descricao, valor, data, conta_fornecedor_id
  ) VALUES (
      conta.negocio_id,
      CONCAT('Fornecedor ', conta.fornecedor, ': ', conta.descricao),
      conta.valor,
      p_data_pagamento,
      conta.id
  ) RETURNING id INTO nova_despesa_id;

  UPDATE public.contas_pagar_fornecedores
  SET status = 'pago', data_pagamento = p_data_pagamento, despesa_id = nova_despesa_id
  WHERE id = conta.id;

  RETURN nova_despesa_id;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_usuarios_atualizado_em') THEN
    CREATE TRIGGER trg_usuarios_atualizado_em
    BEFORE UPDATE ON public.usuarios
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_negocios_atualizado_em') THEN
    CREATE TRIGGER trg_negocios_atualizado_em
    BEFORE UPDATE ON public.negocios
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_profissionais_atualizado_em') THEN
    CREATE TRIGGER trg_profissionais_atualizado_em
    BEFORE UPDATE ON public.profissionais
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_servicos_atualizado_em') THEN
    CREATE TRIGGER trg_servicos_atualizado_em
    BEFORE UPDATE ON public.servicos
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_produtos_atualizado_em') THEN
    CREATE TRIGGER trg_produtos_atualizado_em
    BEFORE UPDATE ON public.produtos
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_despesas_atualizado_em') THEN
    CREATE TRIGGER trg_despesas_atualizado_em
    BEFORE UPDATE ON public.despesas
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_clientes_atualizado_em') THEN
    CREATE TRIGGER trg_clientes_atualizado_em
    BEFORE UPDATE ON public.clientes
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_lista_espera_atualizado_em') THEN
    CREATE TRIGGER trg_lista_espera_atualizado_em
    BEFORE UPDATE ON public.lista_espera
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_agendamentos_atualizado_em') THEN
    CREATE TRIGGER trg_agendamentos_atualizado_em
    BEFORE UPDATE ON public.agendamentos
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_contas_receber_atualizado_em') THEN
    CREATE TRIGGER trg_contas_receber_atualizado_em
    BEFORE UPDATE ON public.contas_receber
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_contas_pagar_fornecedores_atualizado_em') THEN
    CREATE TRIGGER trg_contas_pagar_fornecedores_atualizado_em
    BEFORE UPDATE ON public.contas_pagar_fornecedores
    FOR EACH ROW EXECUTE FUNCTION public.set_atualizado_em();
  END IF;
END $$;

-- Block 5d: Login attempts log
CREATE TABLE IF NOT EXISTS public.login_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    email varchar NOT NULL,
    ip_address varchar NOT NULL,
    criado_em timestamptz NOT NULL DEFAULT now()
);

-- Block 5e: Registration logs
CREATE TABLE IF NOT EXISTS public.registration_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid (),
    ip_address varchar NOT NULL,
    criado_em timestamptz NOT NULL DEFAULT now()
);

-- Atomic increment procedures
CREATE OR REPLACE FUNCTION public.incrementar_tentativas_codigo_verificacao(p_id uuid)
RETURNS int AS $$
DECLARE
  v_attempts int;
BEGIN
  UPDATE public.email_verification_codes
  SET attempts_count = attempts_count + 1
  WHERE id = p_id AND usado_em IS NULL
  RETURNING attempts_count INTO v_attempts;
  
  RETURN v_attempts;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.incrementar_tentativas_codigo_recuperacao(p_id uuid)
RETURNS int AS $$
DECLARE
  v_attempts int;
BEGIN
  UPDATE public.password_reset_codes
  SET attempts_count = attempts_count + 1
  WHERE id = p_id AND usado_em IS NULL
  RETURNING attempts_count INTO v_attempts;
  
  RETURN v_attempts;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

COMMIT;
