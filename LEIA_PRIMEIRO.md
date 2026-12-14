# Ficha da Ordem de Serviço (PDF para o cliente)

NADA foi publicado nem executado no seu Supabase. Você decide quando.

## O que é
Na tela de detalhes de cada OS aparece o bloco **Ficha do Cliente**, com 4 botões:
Visualizar ficha, Baixar PDF, Imprimir ficha e Compartilhar pelo WhatsApp.
A ficha é um PDF A4 (azul e branco) preenchido com os dados que já estão na OS.
É SOMENTE LEITURA: não altera valores, pagamento, status nem caixa, e não cria registros.

## Instalação (nesta ordem)
1. Supabase > SQL Editor: rode `supabase/migrations/0013_os_tecnico_e_tipo_servico.sql`
   (acrescenta 2 colunas opcionais na OS: técnico responsável e identificação do serviço.
   Não mexe nos dados existentes. Pode rodar mais de uma vez.)
2. No terminal do projeto, instale a biblioteca de PDF:
   `npm install jspdf`      (versão testada: ^4.2.1)
   Isso atualiza package.json e package-lock.json: envie os dois no commit.
3. Copie para o projeto (mantendo as pastas):
   - src/lib/ficha-os.ts            (novo)
   - src/lib/ficha-os-pdf.ts        (novo)
   - src/app/os/page.tsx            (substitui; feito em cima da versão com a integração do Caixa)
   Se você mexeu em src/app/os/page.tsx depois da integração do Caixa, me mande antes de substituir.
4. `npm run dev` e teste. Só depois, git push (o Vercel publica sozinho).

## Logotipo
Ainda não recebi o arquivo. Enquanto isso a ficha usa o "W" azul. Para usar o logotipo real:
- salve o arquivo como `public/logo-west.png` (PNG, de preferência fundo transparente), ou
- preencha `logo_url` na tabela configuracoes com o endereço público da imagem.
Os dados da loja (telefone/endereço do cabeçalho) vêm da tabela configuracoes, se estiver preenchida.

## O que cada campo usa
- Cliente/máquina/serviço/valores/pagamento/garantia/entrega: dados da própria OS e do cadastro do cliente.
- "Peças": só o valor (a OS não guarda a lista de peças).
- "Observações do técnico": campo Diagnóstico técnico da OS.
- "Técnico responsável" e "Identificação do serviço": campos novos (migration 0013). Vazios = a ficha não
  mostra a identificação e deixa a linha do técnico em branco para escrever à mão.
- Data de emissão: o dia em que a ficha é gerada.
- OS antiga (sem controle de pagamento): mostra "SEM REGISTRO", nunca inventa "Pago" ou "Pendente".
- Cor, estado geral e acessórios entregues também aparecem (se preenchidos) por já serem dados da OS.

## As duas cláusulas
Estão fixas no código (src/lib/ficha-os.ts) e protegidas: se o texto for alterado ou removido, a ficha NÃO é gerada.
Aparecem no rodapé da última página de todas as fichas, com o texto exato que você enviou (sem as aspas).

## Exemplos
Pasta exemplos_ficha: 3 PDFs com dados fictícios para você ver o visual.
