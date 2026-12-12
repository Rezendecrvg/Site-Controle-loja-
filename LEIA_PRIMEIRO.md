# Ordens de Serviço + Caixa — como instalar

NADA foi publicado nem executado no seu Supabase. Você decide quando.

## 1) Backup (por precaução)
Supabase > Database > Backups. A migration não apaga nada, mas é boa prática.

## 2) Rodar a migration no Supabase (SQL Editor)
Cole e rode `supabase/migrations/0012_os_atendimento_e_pagamento.sql`.
- Pode rodar mais de uma vez sem problema.
- Não depende da 0011.
- Avisos "does not exist, skipping" são normais (é o DROP ... IF EXISTS).
- OS antigas já "Entregue" ou "Cancelada" ficam como "Legado" (sem registro de pagamento).
  Não contam como pendentes nem como recebidas.

## 3) Copiar os arquivos para o projeto (substituem os atuais)
```
src/app/os/page.tsx
src/app/ponto-venda/page.tsx
src/app/relatorios/page.tsx
```
Eles foram feitos em cima da sua versão atual (Site_loja_2.rar). Se você mexeu nesses
3 arquivos depois de me enviar o RAR, me mande antes de substituir.

## 4) Testar local antes de publicar (npm run dev), nesta ordem
1. Caixa / PDV > aba Caixa: abra o caixa.
2. Ordens de Serviço > Nova OS: escolha "Serviço externo", confira que pede endereço/número/bairro.
3. Abra a OS, status "Pronta para retirada", valor de mão de obra/peças, Salvar.
   O caixa NÃO muda; a OS aparece como "Pendente de pagamento".
4. Receber pagamento > forma > Confirmar. Veja na aba Caixa:
   "Entrada — Assistência técnica / OS nº ... — Cliente / forma / tipo / origem".
5. Tente receber de novo: não deixa. Como Administrador, teste o estorno.

## 5) Publicar
Só depois de testar: git add / commit / push (o Vercel publica sozinho).
