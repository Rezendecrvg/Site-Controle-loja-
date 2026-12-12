-- =============================================================================
-- ERP West Máquinas — Ordens de Serviço: tipo de atendimento + pagamento no caixa
-- Rode este arquivo DEPOIS do 0010 (não depende do 0011).
-- É seguro rodar mais de uma vez: nada é apagado e tudo é "IF NOT EXISTS".
--
-- FAÇA UM BACKUP antes (Supabase > Database > Backups), por precaução.
--
-- O que este arquivo faz:
--   1. ordens_servico: tipo de atendimento (Interno/Externo) + endereço do atendimento externo
--   2. ordens_servico: situação do pagamento (independente do status operacional)
--   3. movimentacoes_caixa: vínculo com a OS, forma de pagamento e controle de estorno
--   4. Trava de duplicidade NO BANCO (índice único) + proteção do histórico financeiro
--   5. Funções transacionais: receber_pagamento_os e estornar_pagamento_os
--
-- Regras:
--   - OS pronta/entregue e não paga NÃO mexe no caixa. A entrada só nasce no recebimento.
--   - Uma OS tem no máximo UMA entrada ativa no caixa. Estorno não apaga nada: cria
--     uma saída ligada à entrada original e marca a original como estornada.
--   - OS que já estavam "Entregue" ou "Cancelada" antes desta migration ficam como
--     "Legado" (sem registro de pagamento): não contam como pendentes nem como recebidas.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tipo de atendimento e endereço do atendimento externo
-- -----------------------------------------------------------------------------
ALTER TABLE ordens_servico
  ADD COLUMN IF NOT EXISTS tipo_atendimento        TEXT NOT NULL DEFAULT 'Interno',
  ADD COLUMN IF NOT EXISTS atendimento_endereco    TEXT,
  ADD COLUMN IF NOT EXISTS atendimento_numero      TEXT,
  ADD COLUMN IF NOT EXISTS atendimento_bairro      TEXT,
  ADD COLUMN IF NOT EXISTS atendimento_complemento TEXT,
  ADD COLUMN IF NOT EXISTS atendimento_observacoes TEXT;

ALTER TABLE ordens_servico DROP CONSTRAINT IF EXISTS ck_os_tipo_atendimento;
ALTER TABLE ordens_servico
  ADD CONSTRAINT ck_os_tipo_atendimento CHECK (tipo_atendimento IN ('Interno', 'Externo'));

-- Serviço externo exige endereço, número e bairro (a regra vale no banco, não só na tela)
ALTER TABLE ordens_servico DROP CONSTRAINT IF EXISTS ck_os_atendimento_externo;
ALTER TABLE ordens_servico
  ADD CONSTRAINT ck_os_atendimento_externo CHECK (
    tipo_atendimento <> 'Externo'
    OR (
      NULLIF(BTRIM(atendimento_endereco), '') IS NOT NULL
      AND NULLIF(BTRIM(atendimento_numero), '') IS NOT NULL
      AND NULLIF(BTRIM(atendimento_bairro), '') IS NOT NULL
    )
  );

CREATE INDEX IF NOT EXISTS idx_os_tipo_atendimento ON ordens_servico(tipo_atendimento);

-- -----------------------------------------------------------------------------
-- 2. Situação do pagamento da OS (independente do status operacional)
--    A coluna nova e o ajuste das OS antigas rodam uma única vez.
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ordens_servico' AND column_name = 'pagamento_status'
  ) THEN
    ALTER TABLE ordens_servico
      ADD COLUMN pagamento_status TEXT NOT NULL DEFAULT 'Pendente',
      ADD COLUMN valor_recebido   NUMERIC(12, 2) NOT NULL DEFAULT 0,
      ADD COLUMN pagamento_forma  forma_pagamento,
      ADD COLUMN pago_em          TIMESTAMPTZ;

    -- OS antigas já encerradas: não sabemos se foram pagas, então não inventamos nada
    UPDATE ordens_servico
    SET pagamento_status = 'Legado'
    WHERE status IN ('Entregue', 'Cancelada');
  END IF;
END $$;

ALTER TABLE ordens_servico DROP CONSTRAINT IF EXISTS ck_os_pagamento_status;
ALTER TABLE ordens_servico
  ADD CONSTRAINT ck_os_pagamento_status CHECK (pagamento_status IN ('Pendente', 'Pago', 'Legado'));

ALTER TABLE ordens_servico DROP CONSTRAINT IF EXISTS ck_os_pagamento_consistente;
ALTER TABLE ordens_servico
  ADD CONSTRAINT ck_os_pagamento_consistente CHECK (
    pagamento_status <> 'Pago'
    OR (pago_em IS NOT NULL AND pagamento_forma IS NOT NULL AND valor_recebido > 0)
  );

CREATE INDEX IF NOT EXISTS idx_os_pagamento_status ON ordens_servico(pagamento_status);

-- -----------------------------------------------------------------------------
-- 3. Movimentação de caixa ligada à OS
-- -----------------------------------------------------------------------------
ALTER TABLE movimentacoes_caixa
  ADD COLUMN IF NOT EXISTS origem          TEXT NOT NULL DEFAULT 'Manual',
  ADD COLUMN IF NOT EXISTS os_id           UUID REFERENCES ordens_servico(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS forma_pagamento forma_pagamento,
  ADD COLUMN IF NOT EXISTS estorno_de      UUID REFERENCES movimentacoes_caixa(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS estornada       BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE movimentacoes_caixa DROP CONSTRAINT IF EXISTS ck_mov_caixa_origem;
ALTER TABLE movimentacoes_caixa
  ADD CONSTRAINT ck_mov_caixa_origem CHECK (
    origem IN ('Manual', 'Ordem de Serviço')
    AND ((origem = 'Ordem de Serviço') = (os_id IS NOT NULL))
    AND (estorno_de IS NULL OR os_id IS NOT NULL)
  );

CREATE INDEX IF NOT EXISTS idx_mov_caixa_os ON movimentacoes_caixa(os_id);

-- -----------------------------------------------------------------------------
-- 4. Trava de duplicidade e proteção do histórico
-- -----------------------------------------------------------------------------

-- No máximo UMA entrada ativa (não estornada) por OS — vale para qualquer caminho de gravação
CREATE UNIQUE INDEX IF NOT EXISTS uq_mov_caixa_os_entrada_ativa
  ON movimentacoes_caixa (os_id)
  WHERE os_id IS NOT NULL AND tipo = 'Entrada' AND estorno_de IS NULL AND estornada = FALSE;

-- Cada entrada só pode ser estornada uma vez
CREATE UNIQUE INDEX IF NOT EXISTS uq_mov_caixa_estorno_unico
  ON movimentacoes_caixa (estorno_de)
  WHERE estorno_de IS NOT NULL;

-- Movimentações de OS só nascem/mudam pelas funções abaixo (que ligam a chave "app.os_financeiro").
-- Impede apagar ou editar o histórico financeiro de uma OS direto pela API.
CREATE OR REPLACE FUNCTION trg_mov_caixa_protege_os()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('app.os_financeiro', true) IS DISTINCT FROM 'on' THEN
    IF TG_OP = 'INSERT' AND NEW.os_id IS NOT NULL THEN
      RAISE EXCEPTION 'Entradas de Ordem de Serviço só podem ser registradas pelo recebimento da OS.';
    ELSIF TG_OP IN ('UPDATE', 'DELETE') AND OLD.os_id IS NOT NULL THEN
      RAISE EXCEPTION 'Movimentações de Ordem de Serviço não podem ser alteradas nem apagadas. Use o estorno.';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_mov_caixa_protege_os ON movimentacoes_caixa;
CREATE TRIGGER trg_mov_caixa_protege_os
  BEFORE INSERT OR UPDATE OR DELETE ON movimentacoes_caixa
  FOR EACH ROW EXECUTE FUNCTION trg_mov_caixa_protege_os();

-- A situação do pagamento da OS também só muda pelas funções; e OS paga fica "congelada"
CREATE OR REPLACE FUNCTION trg_os_protege_pagamento()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('app.os_financeiro', true) IS DISTINCT FROM 'on' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.pagamento_status <> 'Pendente' OR NEW.valor_recebido <> 0
         OR NEW.pagamento_forma IS NOT NULL OR NEW.pago_em IS NOT NULL THEN
        RAISE EXCEPTION 'Uma OS nova não pode nascer como paga.';
      END IF;
    ELSIF ROW(NEW.pagamento_status, NEW.valor_recebido, NEW.pagamento_forma, NEW.pago_em)
          IS DISTINCT FROM
          ROW(OLD.pagamento_status, OLD.valor_recebido, OLD.pagamento_forma, OLD.pago_em) THEN
      RAISE EXCEPTION 'A situação do pagamento só pode ser alterada pelo recebimento ou estorno da OS.';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.pagamento_status = 'Pago' THEN
    IF NEW.valor_mao_obra IS DISTINCT FROM OLD.valor_mao_obra
       OR NEW.valor_pecas IS DISTINCT FROM OLD.valor_pecas
       OR NEW.valor_total IS DISTINCT FROM OLD.valor_total THEN
      RAISE EXCEPTION 'A OS nº % já foi paga: estorne o pagamento antes de alterar os valores.', OLD.numero;
    END IF;
    IF NEW.status = 'Cancelada' AND OLD.status <> 'Cancelada' THEN
      RAISE EXCEPTION 'A OS nº % já foi paga: estorne o pagamento antes de cancelar.', OLD.numero;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_os_protege_pagamento ON ordens_servico;
CREATE TRIGGER trg_os_protege_pagamento
  BEFORE INSERT OR UPDATE ON ordens_servico
  FOR EACH ROW EXECUTE FUNCTION trg_os_protege_pagamento();

-- -----------------------------------------------------------------------------
-- 5. Receber o pagamento de uma OS (transação única)
--    O valor SEMPRE vem do banco (valor_total da OS), nunca da tela.
--    Quem recebe é identificado pelo login (auth.uid()), não por um parâmetro.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION receber_pagamento_os(
  p_os_id UUID,
  p_forma_pagamento forma_pagamento
)
RETURNS UUID AS $$
DECLARE
  v_usuario_id UUID;
  v_os RECORD;
  v_caixa_id UUID;
  v_mov_id UUID;
BEGIN
  SELECT id INTO v_usuario_id FROM usuarios WHERE auth_id = auth.uid() AND ativo = TRUE;
  IF v_usuario_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não identificado. Entre no sistema novamente.';
  END IF;

  -- Trava a linha da OS: duas tentativas ao mesmo tempo viram uma fila (a segunda vê "Pago")
  SELECT o.id, o.numero, o.status, o.pagamento_status, o.valor_total, o.tipo_atendimento, c.nome AS cliente_nome
    INTO v_os
  FROM ordens_servico o
  JOIN clientes c ON c.id = o.cliente_id
  WHERE o.id = p_os_id
  FOR UPDATE OF o;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ordem de serviço não encontrada.';
  END IF;

  IF v_os.pagamento_status = 'Pago' THEN
    RAISE EXCEPTION 'A OS nº % já foi paga. Nada foi lançado no caixa.', v_os.numero;
  END IF;

  IF v_os.pagamento_status = 'Legado' THEN
    RAISE EXCEPTION 'A OS nº % é anterior ao controle de pagamentos e não pode ser recebida por aqui.', v_os.numero;
  END IF;

  IF v_os.status = 'Cancelada' THEN
    RAISE EXCEPTION 'A OS nº % está cancelada e não pode ser recebida.', v_os.numero;
  END IF;

  IF v_os.status NOT IN ('Pronta para retirada', 'Entregue') THEN
    RAISE EXCEPTION 'A OS nº % ainda não está pronta (status: %). O recebimento só é liberado quando estiver pronta para retirada ou entregue.',
      v_os.numero, v_os.status;
  END IF;

  IF v_os.valor_total IS NULL OR v_os.valor_total <= 0 THEN
    RAISE EXCEPTION 'Informe o valor da mão de obra e das peças da OS nº % antes de receber.', v_os.numero;
  END IF;

  -- Caixa aberto (FOR SHARE: se o caixa estiver sendo fechado agora, esperamos o fechamento terminar)
  SELECT id INTO v_caixa_id
  FROM caixa
  WHERE status = 'Aberto'
  ORDER BY criado_em DESC
  LIMIT 1
  FOR SHARE;

  IF v_caixa_id IS NULL THEN
    RAISE EXCEPTION 'Abra o caixa antes de receber o pagamento da OS.';
  END IF;

  PERFORM set_config('app.os_financeiro', 'on', true);

  INSERT INTO movimentacoes_caixa
    (caixa_id, tipo, valor, motivo, responsavel_id, origem, os_id, forma_pagamento, observacao)
  VALUES (
    v_caixa_id, 'Entrada', v_os.valor_total,
    'Assistência Técnica — OS nº ' || v_os.numero || ' — ' || v_os.cliente_nome || ' · ' || v_os.tipo_atendimento,
    v_usuario_id, 'Ordem de Serviço', v_os.id, p_forma_pagamento,
    'Recebimento de Ordem de Serviço'
  )
  RETURNING id INTO v_mov_id;

  UPDATE ordens_servico
  SET pagamento_status = 'Pago',
      valor_recebido   = v_os.valor_total,
      pagamento_forma  = p_forma_pagamento,
      pago_em          = NOW()
  WHERE id = v_os.id;

  PERFORM set_config('app.os_financeiro', 'off', true);

  RETURN v_mov_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- -----------------------------------------------------------------------------
-- 6. Estornar o pagamento de uma OS (somente Administrador)
--    Não apaga nada: cria uma SAÍDA ligada à entrada original e marca a original como estornada.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION estornar_pagamento_os(
  p_os_id UUID,
  p_motivo TEXT
)
RETURNS UUID AS $$
DECLARE
  v_usuario_id UUID;
  v_perfil perfil_usuario;
  v_os RECORD;
  v_orig RECORD;
  v_caixa_id UUID;
  v_estorno_id UUID;
  v_motivo TEXT := NULLIF(BTRIM(COALESCE(p_motivo, '')), '');
BEGIN
  SELECT id, perfil INTO v_usuario_id, v_perfil FROM usuarios WHERE auth_id = auth.uid() AND ativo = TRUE;
  IF v_usuario_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não identificado. Entre no sistema novamente.';
  END IF;

  IF v_perfil <> 'Administrador' THEN
    RAISE EXCEPTION 'Somente o Administrador pode estornar o pagamento de uma OS.';
  END IF;

  IF v_motivo IS NULL THEN
    RAISE EXCEPTION 'Informe o motivo do estorno.';
  END IF;

  SELECT o.id, o.numero, o.pagamento_status, o.tipo_atendimento, c.nome AS cliente_nome
    INTO v_os
  FROM ordens_servico o
  JOIN clientes c ON c.id = o.cliente_id
  WHERE o.id = p_os_id
  FOR UPDATE OF o;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ordem de serviço não encontrada.';
  END IF;

  IF v_os.pagamento_status <> 'Pago' THEN
    RAISE EXCEPTION 'A OS nº % não está paga, não há o que estornar.', v_os.numero;
  END IF;

  SELECT id, valor, forma_pagamento INTO v_orig
  FROM movimentacoes_caixa
  WHERE os_id = v_os.id AND tipo = 'Entrada' AND estorno_de IS NULL AND estornada = FALSE
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Não encontrei a entrada de caixa desta OS. Procure o suporte antes de continuar.';
  END IF;

  SELECT id INTO v_caixa_id
  FROM caixa
  WHERE status = 'Aberto'
  ORDER BY criado_em DESC
  LIMIT 1
  FOR SHARE;

  IF v_caixa_id IS NULL THEN
    RAISE EXCEPTION 'Abra o caixa para registrar o estorno (a devolução sai do caixa de hoje).';
  END IF;

  PERFORM set_config('app.os_financeiro', 'on', true);

  INSERT INTO movimentacoes_caixa
    (caixa_id, tipo, valor, motivo, responsavel_id, origem, os_id, forma_pagamento, estorno_de, observacao)
  VALUES (
    v_caixa_id, 'Saída', v_orig.valor,
    'ESTORNO — Assistência Técnica — OS nº ' || v_os.numero || ' — ' || v_os.cliente_nome || ' · ' || v_os.tipo_atendimento,
    v_usuario_id, 'Ordem de Serviço', v_os.id, v_orig.forma_pagamento, v_orig.id,
    'Estorno: ' || v_motivo
  )
  RETURNING id INTO v_estorno_id;

  UPDATE movimentacoes_caixa SET estornada = TRUE WHERE id = v_orig.id;

  UPDATE ordens_servico
  SET pagamento_status = 'Pendente',
      valor_recebido   = 0,
      pagamento_forma  = NULL,
      pago_em          = NULL
  WHERE id = v_os.id;

  PERFORM set_config('app.os_financeiro', 'off', true);

  RETURN v_estorno_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION receber_pagamento_os(UUID, forma_pagamento) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION estornar_pagamento_os(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION receber_pagamento_os(UUID, forma_pagamento) TO authenticated;
GRANT EXECUTE ON FUNCTION estornar_pagamento_os(UUID, TEXT) TO authenticated;

-- =============================================================================
-- FIM
-- =============================================================================
