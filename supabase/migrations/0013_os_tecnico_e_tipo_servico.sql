-- =============================================================================
-- ERP West Máquinas — Ficha da OS: técnico responsável e tipo de serviço
-- Rode DEPOIS do 0012. Seguro rodar mais de uma vez. Não apaga nem altera dados.
--
-- Por que existe: a ficha da OS precisa mostrar quem foi o técnico e se o serviço é
-- garantia, particular ou reclamação, e a OS não guardava nenhuma das duas informações.
--
-- O que faz: acrescenta 2 colunas OPCIONAIS na tabela ordens_servico.
--   - tecnico_responsavel : nome digitado do técnico
--   - tipo_servico        : 'Garantia' | 'Serviço particular' | 'Reclamação'
-- Vazio (NULL) = "não informado". Todas as OS antigas ficam assim, e a ficha
-- simplesmente não mostra o campo. Nada é preenchido automaticamente.
--
-- Não mexe em valores, pagamentos nem no caixa.
-- =============================================================================

ALTER TABLE ordens_servico
  ADD COLUMN IF NOT EXISTS tecnico_responsavel TEXT,
  ADD COLUMN IF NOT EXISTS tipo_servico        TEXT;

ALTER TABLE ordens_servico DROP CONSTRAINT IF EXISTS ck_os_tipo_servico;
ALTER TABLE ordens_servico
  ADD CONSTRAINT ck_os_tipo_servico
  CHECK (tipo_servico IS NULL OR tipo_servico IN ('Garantia', 'Serviço particular', 'Reclamação'));

-- =============================================================================
-- FIM
-- =============================================================================
