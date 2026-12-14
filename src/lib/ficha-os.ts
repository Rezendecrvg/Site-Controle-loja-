// src/lib/ficha-os.ts
// Dados da ficha da Ordem de Serviço (comprovante para o cliente).
//
// Regras deste arquivo:
//  - SOMENTE LEITURA: nada aqui grava no banco, mexe no caixa ou muda o status da OS.
//  - Não inventa informação: o que não está cadastrado fica de fora (ou discreto).
//  - As duas cláusulas do rodapé são fixas e protegidas (ver CLAUSULAS_FICHA).

// ============================================================================
// Cláusulas obrigatórias (rodapé de TODAS as fichas) — texto exato
// ============================================================================
export const CLAUSULAS_FICHA = Object.freeze([
  Object.freeze({
    titulo: "CLÁUSULA 1 – GARANTIA DOS SERVIÇOS",
    texto:
      "A garantia dos serviços refere-se somente à mão de obra. Se houver necessidade de troca de peças, os custos adicionais serão de responsabilidade do cliente.",
  }),
  Object.freeze({
    titulo: "CLÁUSULA 2 – PRAZO PARA RETIRADA",
    texto:
      "Para os serviços internos, caso a mercadoria não seja retirada no prazo de 90 dias, será vendida pelo valor correspondente ao conserto.",
  }),
]);

/**
 * Trava de segurança: a ficha só é gerada se as duas cláusulas estiverem presentes e intactas.
 * Se alguém alterar ou remover as constantes acima por engano, a geração falha em vez de
 * entregar um documento sem as cláusulas.
 */
export function garantirClausulas(clausulas: ReadonlyArray<{ titulo: string; texto: string }> = CLAUSULAS_FICHA): void {
  const esperadas = [
    ["CLÁUSULA 1 – GARANTIA DOS SERVIÇOS", "A garantia dos serviços refere-se somente à mão de obra. Se houver necessidade de troca de peças, os custos adicionais serão de responsabilidade do cliente."],
    ["CLÁUSULA 2 – PRAZO PARA RETIRADA", "Para os serviços internos, caso a mercadoria não seja retirada no prazo de 90 dias, será vendida pelo valor correspondente ao conserto."],
  ];
  const ok =
    clausulas.length === 2 &&
    esperadas.every(([titulo, texto], i) => clausulas[i].titulo === titulo && clausulas[i].texto === texto);
  if (!ok) {
    throw new Error("As cláusulas obrigatórias da ficha estão ausentes ou foram alteradas. A ficha não foi gerada.");
  }
}

// ============================================================================
// Tipos
// ============================================================================
/** Campos da OS que a ficha usa (a interface OS da tela já tem todos). */
export interface OSParaFicha {
  numero: number;
  marca_maquina: string;
  modelo_maquina: string;
  numero_serie: string | null;
  cor_maquina: string | null;
  estado_geral: string | null;
  acessorios_entregues: string | null;
  defeito_informado: string;
  diagnostico: string | null;
  servico_executado: string | null;
  valor_mao_obra: number | string;
  valor_pecas: number | string;
  valor_total: number | string;
  status: string;
  data_entrada: string;
  previsao_entrega: string | null;
  data_entrega?: string | null;
  garantia_dias: number | null;
  tipo_atendimento: "Interno" | "Externo";
  atendimento_endereco: string | null;
  atendimento_numero: string | null;
  atendimento_bairro: string | null;
  atendimento_complemento: string | null;
  atendimento_observacoes: string | null;
  pagamento_status: "Pendente" | "Pago" | "Legado";
  pagamento_forma: string | null;
  pago_em: string | null;
  tecnico_responsavel?: string | null;
  tipo_servico?: string | null;
}

export interface ClienteParaFicha {
  nome: string;
  telefone: string | null;
  whatsapp: string | null;
  cpf: string | null;
  endereco: string | null;
  bairro: string | null;
  cidade: string | null;
  cep: string | null;
}

export interface LojaParaFicha {
  nome_loja: string | null;
  telefone: string | null;
  whatsapp: string | null;
  endereco: string | null;
}

export type SituacaoPagamentoFicha = "Pago" | "Pendente" | "Sem registro" | "OS cancelada";

export interface FichaOS {
  numero: number;
  emitidaEm: string; // YYYY-MM-DD (dia em que a ficha foi gerada, no fuso de Brasília)
  loja: { nome: string; contato: string };
  cliente: { nome: string; telefone: string; endereco: string; documento: string };
  maquina: {
    marca: string;
    modelo: string;
    numeroSerie: string;
    cor: string;
    estadoGeral: string;
    acessorios: string;
    defeito: string;
  };
  atendimento: { tipo: "Interno" | "Externo"; descricao: string; endereco: string; observacoes: string };
  servico: { executado: string; observacoesTecnico: string };
  valores: {
    definidos: boolean;
    /** true quando serviço + peças = total. OS antigas podem ter só o total registrado. */
    detalhado: boolean;
    maoDeObra: number;
    pecas: number;
    total: number;
    formaPagamento: string;
    situacao: SituacaoPagamentoFicha;
    pagoEm: string; // ISO ou ""
  };
  garantia: { dias: number; tipoServico: string; validaAte: string };
  entrega: { recebimentoEm: string; previsaoEm: string; entregueEm: string; tecnico: string };
  clausulas: ReadonlyArray<{ titulo: string; texto: string }>;
}

// ============================================================================
// Utilitários de formatação (sem dependência de navegador: rodam também no Node)
// ============================================================================
const FUSO = "America/Sao_Paulo";

export const brl = (valor: number) =>
  "R$ " + valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Dia (YYYY-MM-DD) de um instante, no fuso de Brasília. */
export function diaLocal(valor: string | Date): string {
  const d = typeof valor === "string" ? new Date(valor) : valor;
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** "2026-12-10" ou timestamp -> "10/12/2026" (sem risco de voltar um dia por causa de fuso). */
export function dataBR(valor: string): string {
  if (!valor) return "";
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : diaLocal(valor);
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

export function dataHoraBR(valor: string): string {
  if (!valor) return "";
  const hora = new Date(valor).toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });
  return `${dataBR(valor)} às ${hora}`;
}

function somarDias(iso: string, dias: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

const texto = (v: string | null | undefined) => (v ?? "").toString().trim();
const num = (v: number | string | null | undefined) => Number(v ?? 0) || 0;

// ============================================================================
// Monta a ficha a partir dos dados JÁ cadastrados
// ============================================================================
export function montarFichaOS(
  os: OSParaFicha,
  cliente: ClienteParaFicha,
  loja: LojaParaFicha | null,
  agora: Date = new Date()
): FichaOS {
  garantirClausulas();

  const maoDeObra = num(os.valor_mao_obra);
  const pecas = num(os.valor_pecas);
  const total = num(os.valor_total);

  // Situação do pagamento: reflete exatamente a integração com o caixa (não calcula nada)
  let situacao: SituacaoPagamentoFicha;
  if (os.status === "Cancelada") situacao = "OS cancelada";
  else if (os.pagamento_status === "Pago") situacao = "Pago";
  else if (os.pagamento_status === "Legado") situacao = "Sem registro";
  else situacao = "Pendente";
  const pago = situacao === "Pago";

  const enderecoCliente = [texto(cliente.endereco), texto(cliente.bairro), texto(cliente.cidade), texto(cliente.cep) && `CEP ${texto(cliente.cep)}`]
    .filter(Boolean)
    .join(", ");

  const externo = os.tipo_atendimento === "Externo";
  const enderecoAtendimento = externo
    ? [
        [texto(os.atendimento_endereco), texto(os.atendimento_numero)].filter(Boolean).join(", "),
        texto(os.atendimento_complemento),
        texto(os.atendimento_bairro),
      ]
        .filter(Boolean)
        .join(" - ")
    : "";

  const garantiaDias = num(os.garantia_dias);
  const entregueEm = texto(os.data_entrega);
  const validaAte = entregueEm && garantiaDias > 0 ? somarDias(diaLocal(entregueEm), garantiaDias) : "";

  const contatoLoja = [
    [texto(loja?.whatsapp) || texto(loja?.telefone)].filter(Boolean).join(""),
    texto(loja?.endereco),
  ]
    .filter(Boolean)
    .join("  |  ");

  return {
    numero: os.numero,
    emitidaEm: diaLocal(agora),
    loja: { nome: texto(loja?.nome_loja) || "West Máquinas", contato: contatoLoja },
    cliente: {
      nome: texto(cliente.nome),
      telefone: texto(cliente.telefone) || texto(cliente.whatsapp),
      endereco: enderecoCliente,
      documento: texto(cliente.cpf),
    },
    maquina: {
      marca: texto(os.marca_maquina),
      modelo: texto(os.modelo_maquina),
      numeroSerie: texto(os.numero_serie),
      cor: texto(os.cor_maquina),
      estadoGeral: texto(os.estado_geral),
      acessorios: texto(os.acessorios_entregues),
      defeito: texto(os.defeito_informado),
    },
    atendimento: {
      tipo: os.tipo_atendimento,
      descricao: externo ? "Externo - realizado no endereço do cliente" : "Interno - realizado na oficina da West Máquinas",
      endereco: enderecoAtendimento,
      observacoes: externo ? texto(os.atendimento_observacoes) : "",
    },
    servico: {
      executado: texto(os.servico_executado),
      observacoesTecnico: texto(os.diagnostico),
    },
    valores: {
      definidos: total > 0 || maoDeObra > 0 || pecas > 0,
      detalhado: Math.abs(maoDeObra + pecas - total) < 0.005,
      maoDeObra,
      pecas,
      total,
      formaPagamento: pago ? texto(os.pagamento_forma) : "",
      situacao,
      pagoEm: pago ? texto(os.pago_em) : "",
    },
    garantia: { dias: garantiaDias, tipoServico: texto(os.tipo_servico), validaAte },
    entrega: {
      recebimentoEm: texto(os.data_entrada),
      previsaoEm: texto(os.previsao_entrega),
      entregueEm,
      tecnico: texto(os.tecnico_responsavel),
    },
    clausulas: CLAUSULAS_FICHA,
  };
}

// ============================================================================
// Compartilhamento (WhatsApp)
// ============================================================================
/** Deixa só dígitos e garante o DDI 55 do Brasil. Retorna "" se não houver número. */
export function normalizarTelefoneBR(valor: string | null | undefined): string {
  const d = (valor ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("55") && d.length >= 12) return d;
  return "55" + d;
}

export function nomeArquivoFicha(ficha: Pick<FichaOS, "numero">): string {
  return `Ficha-OS-${ficha.numero}.pdf`;
}

export function mensagemWhatsApp(ficha: FichaOS): string {
  const primeiroNome = ficha.cliente.nome.split(" ")[0] || "";
  return `Olá${primeiroNome ? ", " + primeiroNome : ""}! Segue a ficha da Ordem de Serviço nº ${ficha.numero} da ${ficha.loja.nome}.`;
}

export interface AmbienteCompartilhar {
  nav: { share?: (dados: unknown) => Promise<void>; canShare?: (dados: unknown) => boolean };
  baixar: (pdf: Blob, nomeArquivo: string) => void;
  abrirUrl: (url: string) => void;
}

export type ResultadoCompartilhar = "compartilhado" | "baixado_e_conversa_aberta" | "baixado" | "cancelado";

/**
 * 1) Se o aparelho permite compartilhar arquivos (celular, e alguns computadores): abre o
 *    compartilhamento nativo com o PDF anexado (é só escolher o WhatsApp e o contato).
 * 2) Senão: baixa o PDF e abre a conversa do WhatsApp com o cliente (número cadastrado),
 *    para anexar o arquivo baixado.
 */
export async function compartilharFicha(
  ficha: FichaOS,
  pdf: Blob,
  telefone: string | null | undefined,
  amb: AmbienteCompartilhar
): Promise<ResultadoCompartilhar> {
  const nomeArquivo = nomeArquivoFicha(ficha);
  const mensagem = mensagemWhatsApp(ficha);

  if (typeof File !== "undefined" && amb.nav.share && amb.nav.canShare) {
    const arquivo = new File([pdf], nomeArquivo, { type: "application/pdf" });
    const dados = { files: [arquivo], title: `Ordem de Serviço nº ${ficha.numero}`, text: mensagem };
    if (amb.nav.canShare(dados)) {
      try {
        await amb.nav.share(dados);
        return "compartilhado";
      } catch (e) {
        if ((e as { name?: string })?.name === "AbortError") return "cancelado"; // a pessoa fechou a janela
        // qualquer outro erro: cai no plano B abaixo
      }
    }
  }

  amb.baixar(pdf, nomeArquivo);
  const numero = normalizarTelefoneBR(telefone);
  if (!numero) return "baixado";
  amb.abrirUrl(`https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`);
  return "baixado_e_conversa_aberta";
}

/** Abre só a conversa com o cliente (sem anexar nada). Retorna false se o cliente não tem telefone. */
export function abrirConversaCliente(
  ficha: FichaOS,
  telefone: string | null | undefined,
  abrirUrl: (url: string) => void
): boolean {
  const numero = normalizarTelefoneBR(telefone);
  if (!numero) return false;
  abrirUrl(`https://wa.me/${numero}?text=${encodeURIComponent(mensagemWhatsApp(ficha))}`);
  return true;
}
