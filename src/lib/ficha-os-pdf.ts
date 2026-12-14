// src/lib/ficha-os-pdf.ts
// Desenha o PDF (A4) da ficha da Ordem de Serviço. Texto vetorial: fica nítido na impressão e no celular.
// SOMENTE LEITURA: só recebe os dados já montados (FichaOS) e devolve o arquivo.

import type { jsPDF as JsPDF } from "jspdf";
import { type FichaOS, brl, dataBR, dataHoraBR, garantirClausulas } from "./ficha-os";

export interface LogoFicha {
  dataUrl: string; // PNG
  proporcao: number; // largura / altura
}

type Cor = [number, number, number];
const AZUL: Cor = [11, 58, 130];
const AZUL_CLARO: Cor = [232, 240, 251];
const AZUL_LINHA: Cor = [170, 195, 232];
const TEXTO: Cor = [31, 41, 55];
const CINZA: Cor = [107, 114, 128];
const VERDE: Cor = [21, 128, 61];
const AMBAR: Cor = [180, 83, 9];

const W = 210;
const H = 297;
const ML = 12;
const MR = 12;
const CW = W - ML - MR; // largura útil (186 mm)

/** mm por linha para uma fonte de `pt` pontos */
const lh = (pt: number) => pt * 0.3528 * 1.25;

/**
 * Fontes padrão do PDF só desenham caracteres do Latin-1. Troca aspas/travessões "especiais" por
 * equivalentes simples e remove o que não dá para desenhar (ex.: emojis), para nunca sair lixo.
 */
export function limparTexto(entrada: string): string {
  return (entrada ?? "")
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[\u2022\u25CF\u00B7]/g, "-")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\n\u0020-\u007E\u00A0-\u00FF\u2013\u2014]/g, "")
    .replace(/[ \t]{2,}/g, " ");
}

export function criarPDFFicha(JsPDFClass: typeof JsPDF, ficha: FichaOS, logo: LogoFicha | null = null): JsPDF {
  garantirClausulas(ficha.clausulas);

  const doc = new JsPDFClass({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
  doc.setProperties({
    title: `Ordem de Serviço nº ${ficha.numero} - ${ficha.loja.nome}`,
    subject: "Ficha da Ordem de Serviço",
    author: ficha.loja.nome,
  });

  // ----- medidas do rodapé (cláusulas), para reservar espaço em todas as páginas -----
  const PAD = 2.2;
  const medirClausula = (texto: string) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.6);
    const linhas = doc.splitTextToSize(limparTexto(texto), CW - 8) as string[];
    return { linhas, altura: PAD + lh(8) + 1 + linhas.length * lh(8.6) + PAD };
  };
  const clausulas = ficha.clausulas.map((c) => ({ ...c, ...medirClausula(c.texto) }));
  const GAP = 2.6;
  const ALTURA_RODAPE = clausulas.reduce((a, c) => a + c.altura, 0) + GAP * (clausulas.length - 1);
  const topoRodape = H - 10 - ALTURA_RODAPE;
  const limiteCorpo = topoRodape - 5;

  let y = 0;

  const definirTexto = (cor: Cor) => doc.setTextColor(cor[0], cor[1], cor[2]);

  // ----- cabeçalhos -----
  const cabecalhoPrimeiraPagina = () => {
    doc.setFillColor(...AZUL);
    doc.rect(0, 0, W, 29, "F");

    // logotipo: imagem (se houver) ou o "W" da marca
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(ML, 4.5, 20, 20, 2.2, 2.2, "F");
    if (logo) {
      const maxW = 16;
      const maxH = 16;
      let w = maxW;
      let h = w / logo.proporcao;
      if (h > maxH) {
        h = maxH;
        w = h * logo.proporcao;
      }
      doc.addImage(logo.dataUrl, "PNG", ML + (20 - w) / 2, 4.5 + (20 - h) / 2, w, h);
    } else {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(24);
      definirTexto(AZUL);
      doc.text("W", ML + 10, 18.7, { align: "center" });
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(255, 255, 255);
    doc.text(limparTexto(ficha.loja.nome), 36, ficha.loja.contato ? 13.5 : 16.5);

    if (ficha.loja.contato) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      const linhas = (doc.splitTextToSize(limparTexto(ficha.loja.contato), 108) as string[]).slice(0, 2);
      linhas.forEach((l, i) => doc.text(l, 36, 19 + i * lh(7.8)));
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text("ORDEM DE SERVIÇO", W - MR, 10.5, { align: "right" });
    doc.setFontSize(24);
    doc.text(`Nº ${ficha.numero}`, W - MR, 21.5, { align: "right" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    definirTexto(CINZA);
    doc.text(`Emitida em ${dataBR(ficha.emitidaEm)}`, W - MR, 34, { align: "right" });

    y = 37.5;
  };

  const cabecalhoContinuacao = () => {
    doc.setFillColor(...AZUL);
    doc.rect(0, 0, W, 13, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text(limparTexto(ficha.loja.nome), ML, 8.6);
    doc.setFont("helvetica", "normal");
    doc.text(`Ordem de Serviço nº ${ficha.numero} (continuação)`, W - MR, 8.6, { align: "right" });
    y = 20;
  };

  const garantirEspaco = (altura: number) => {
    if (y + altura > limiteCorpo) {
      doc.addPage();
      cabecalhoContinuacao();
    }
  };

  // ----- blocos de conteúdo -----
  const secao = (titulo: string) => {
    garantirEspaco(16);
    y += 3;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.6);
    definirTexto(AZUL);
    doc.text(titulo, ML, y);
    doc.setDrawColor(...AZUL_LINHA);
    doc.setLineWidth(0.3);
    doc.line(ML, y + 1.5, W - MR, y + 1.5);
    y += 4.4;
  };

  type Campo = { rotulo: string; valor: string; w: number };

  const alturaCampo = (c: Campo) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    const linhas = doc.splitTextToSize(limparTexto(c.valor), c.w - 3) as string[];
    return 5.9 + (linhas.length - 1) * lh(9.5) + 2.3;
  };

  /** Uma fileira de campos curtos lado a lado (só os que têm valor; a largura se redistribui). */
  const fileira = (campos: Campo[]) => {
    const validos = campos.filter((c) => limparTexto(c.valor).trim() !== "");
    if (!validos.length) return;
    const soma = validos.reduce((a, c) => a + c.w, 0);
    const escala = CW / soma;
    const ajustados = validos.map((c) => ({ ...c, w: c.w * escala }));
    const h = Math.max(...ajustados.map(alturaCampo));
    garantirEspaco(h);
    let x = ML;
    ajustados.forEach((c) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.6);
      definirTexto(CINZA);
      doc.text(c.rotulo.toUpperCase(), x, y + 1.9);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      definirTexto(TEXTO);
      const linhas = doc.splitTextToSize(limparTexto(c.valor), c.w - 3) as string[];
      linhas.forEach((l, i) => doc.text(l, x, y + 5.9 + i * lh(9.5)));
      x += c.w;
    });
    y += h;
  };

  /** Texto longo em largura total; pode continuar na página seguinte. */
  const blocoTexto = (rotulo: string, valor: string) => {
    const limpo = limparTexto(valor).trim();
    if (!limpo) return;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    const linhas = doc.splitTextToSize(limpo, CW - 2) as string[];
    garantirEspaco(5.9 + lh(9.5));
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.6);
    definirTexto(CINZA);
    doc.text(rotulo.toUpperCase(), ML, y + 1.9);
    y += 3.9;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    definirTexto(TEXTO);
    linhas.forEach((l) => {
      garantirEspaco(lh(9.5) + 0.5);
      doc.text(l, ML, y + 2);
      y += lh(9.5);
    });
    y += 1.9;
  };

  // ============================================================ PÁGINA 1
  cabecalhoPrimeiraPagina();

  // ----- Dados do cliente -----
  secao("DADOS DO CLIENTE");
  fileira([
    { rotulo: "Nome", valor: ficha.cliente.nome, w: 92 },
    { rotulo: "Telefone", valor: ficha.cliente.telefone, w: 44 },
    { rotulo: "CPF/CNPJ", valor: ficha.cliente.documento, w: 50 },
  ]);
  fileira([{ rotulo: "Endereço", valor: ficha.cliente.endereco, w: 186 }]);

  // ----- Dados da máquina -----
  secao("DADOS DA MÁQUINA");
  fileira([
    { rotulo: "Marca", valor: ficha.maquina.marca, w: 46 },
    { rotulo: "Modelo", valor: ficha.maquina.modelo, w: 60 },
    { rotulo: "Nº de série", valor: ficha.maquina.numeroSerie, w: 46 },
    { rotulo: "Cor", valor: ficha.maquina.cor, w: 34 },
  ]);
  fileira([
    { rotulo: "Estado geral", valor: ficha.maquina.estadoGeral, w: 93 },
    { rotulo: "Acessórios entregues junto", valor: ficha.maquina.acessorios, w: 93 },
  ]);
  blocoTexto("Defeito relatado pelo cliente", ficha.maquina.defeito);

  // ----- Tipo de atendimento -----
  secao("TIPO DE ATENDIMENTO");
  {
    garantirEspaco(7);
    const rotulo = ficha.atendimento.tipo === "Externo" ? "EXTERNO" : "INTERNO";
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.4);
    const wChip = doc.getTextWidth(rotulo) + 5;
    doc.setFillColor(...AZUL_CLARO);
    doc.roundedRect(ML, y - 0.4, wChip, 5.4, 1.2, 1.2, "F");
    definirTexto(AZUL);
    doc.text(rotulo, ML + 2.5, y + 3.3);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    definirTexto(TEXTO);
    doc.text(limparTexto(ficha.atendimento.descricao), ML + wChip + 3, y + 3.4);
    y += 7.4;
  }
  blocoTexto("Endereço do atendimento", ficha.atendimento.endereco);
  blocoTexto("Observações sobre o atendimento externo", ficha.atendimento.observacoes);

  // ----- Serviço realizado -----
  if (ficha.servico.executado || ficha.servico.observacoesTecnico) {
    secao("SERVIÇO REALIZADO");
    blocoTexto("Descrição do serviço executado", ficha.servico.executado);
    blocoTexto("Observações do técnico", ficha.servico.observacoesTecnico);
  }

  // ----- Valores e pagamento -----
  secao("VALORES E PAGAMENTO");
  if (!ficha.valores.definidos) {
    garantirEspaco(7);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(9);
    definirTexto(CINZA);
    doc.text("Valores ainda não definidos para esta ordem de serviço.", ML, y + 3);
    y += 7;
  } else {
    const LINHA = 6.2;
    const larguraTab = 104;
    const linhasTab: Array<{ rotulo: string; valor: string; destaque?: boolean }> = ficha.valores.detalhado
      ? [
          { rotulo: "Valor do serviço (mão de obra)", valor: brl(ficha.valores.maoDeObra) },
          { rotulo: "Valor das peças", valor: brl(ficha.valores.pecas) },
          { rotulo: "VALOR TOTAL", valor: brl(ficha.valores.total), destaque: true },
        ]
      : [{ rotulo: "VALOR TOTAL", valor: brl(ficha.valores.total), destaque: true }];
    const alturaBloco = ficha.valores.detalhado ? linhasTab.length * LINHA : 3 * LINHA;
    garantirEspaco(alturaBloco + 3);
    const topo = y;

    linhasTab.forEach((l, i) => {
      const yl = topo + i * LINHA;
      if (l.destaque) {
        doc.setFillColor(...AZUL_CLARO);
        doc.rect(ML, yl, larguraTab, LINHA, "F");
      } else {
        doc.setDrawColor(...AZUL_LINHA);
        doc.setLineWidth(0.2);
        doc.line(ML, yl + LINHA, ML + larguraTab, yl + LINHA);
      }
      doc.setFont("helvetica", l.destaque ? "bold" : "normal");
      doc.setFontSize(l.destaque ? 10.5 : 9.5);
      definirTexto(l.destaque ? AZUL : TEXTO);
      doc.text(l.rotulo, ML + 2.5, yl + 4.3);
      doc.text(l.valor, ML + larguraTab - 2.5, yl + 4.3, { align: "right" });
    });
    if (!ficha.valores.detalhado) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(7.6);
      definirTexto(CINZA);
      doc.text("Valor total registrado, sem detalhamento de serviço e peças.", ML + 2.5, topo + LINHA + 4.3);
    }

    // lado direito: situação (selo) e, abaixo, forma e data do pagamento lado a lado
    const xd = ML + larguraTab + 8;
    const wd = CW - larguraTab - 8;
    let yd = topo;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.6);
    definirTexto(CINZA);
    doc.text("SITUAÇÃO DO PAGAMENTO", xd, yd + 1.9);
    const situ = ficha.valores.situacao;
    const corSitu: Cor = situ === "Pago" ? VERDE : situ === "Pendente" ? AMBAR : CINZA;
    const textoSitu = situ.toUpperCase();
    doc.setFontSize(8.6);
    const wBadge = doc.getTextWidth(textoSitu) + 7;
    doc.setFillColor(...corSitu);
    doc.roundedRect(xd, yd + 3.3, wBadge, 5.6, 1.4, 1.4, "F");
    doc.setTextColor(255, 255, 255);
    doc.text(textoSitu, xd + wBadge / 2, yd + 7.2, { align: "center" });
    yd += 11;

    const subcampos: Array<{ rotulo: string; valor: string }> = [];
    if (ficha.valores.formaPagamento) subcampos.push({ rotulo: "Forma de pagamento", valor: limparTexto(ficha.valores.formaPagamento) });
    if (ficha.valores.pagoEm) subcampos.push({ rotulo: "Data do pagamento", valor: dataBR(ficha.valores.pagoEm) });
    subcampos.forEach((c, i) => {
      const xs = xd + i * (wd / 2);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.6);
      definirTexto(CINZA);
      doc.text(c.rotulo.toUpperCase(), xs, yd + 1.9);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      definirTexto(TEXTO);
      doc.text(c.valor, xs, yd + 5.9);
    });
    if (subcampos.length) yd += 8.2;
    if (situ === "Sem registro") {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(7.6);
      definirTexto(CINZA);
      (doc.splitTextToSize("OS anterior ao controle de pagamentos do sistema.", wd) as string[]).forEach((l, i) =>
        doc.text(l, xd, yd + 2 + i * lh(7.6))
      );
      yd += 8;
    }
    y = Math.max(topo + alturaBloco, yd) + 1.5;
  }

  // ----- Garantia -----
  if (ficha.garantia.dias > 0 || ficha.garantia.tipoServico) {
    secao("GARANTIA");
    fileira([
      { rotulo: "Prazo de garantia", valor: ficha.garantia.dias > 0 ? `${ficha.garantia.dias} dias` : "", w: 50 },
      {
        rotulo: "Validade",
        valor:
          ficha.garantia.dias > 0
            ? ficha.garantia.validaAte
              ? `até ${dataBR(ficha.garantia.validaAte)}`
              : "a contar da entrega da máquina"
            : "",
        w: 80,
      },
      { rotulo: "Identificação do serviço", valor: ficha.garantia.tipoServico, w: 56 },
    ]);
  }

  // ----- Entrega e responsáveis -----
  secao("ENTREGA E RESPONSÁVEIS");
  fileira([
    { rotulo: "Recebimento da máquina", valor: dataHoraBR(ficha.entrega.recebimentoEm), w: 52 },
    { rotulo: "Previsão de entrega", valor: dataBR(ficha.entrega.previsaoEm), w: 36 },
    { rotulo: "Entregue em", valor: dataBR(ficha.entrega.entregueEm), w: 36 },
    { rotulo: "Técnico responsável", valor: ficha.entrega.tecnico, w: 62 },
  ]);

  // assinaturas (a linha do técnico fica em branco quando o nome não foi cadastrado)
  garantirEspaco(26);
  {
    y += 5;
    const wl = 84;
    const xs = [ML, W - MR - wl];
    const yl = y + 11;
    doc.setDrawColor(...TEXTO);
    doc.setLineWidth(0.3);
    xs.forEach((x) => doc.line(x, yl, x + wl, yl));
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    definirTexto(TEXTO);
    doc.text("Responsável pela entrega", xs[0], yl + 3.8);
    doc.text("Cliente", xs[1], yl + 3.8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);
    definirTexto(CINZA);
    doc.text(limparTexto(ficha.entrega.tecnico ? `Técnico: ${ficha.entrega.tecnico}` : "Técnico responsável: ______________________"), xs[0], yl + 7.6);
    doc.text(limparTexto(ficha.cliente.nome), xs[1], yl + 7.6);
    y = yl + 9;
  }

  // ============================================================ RODAPÉ FIXO (cláusulas) — sempre na última página
  {
    const totalPaginas = doc.getNumberOfPages();
    doc.setPage(totalPaginas);
    // se o corpo invadiu a área do rodapé (não deveria, pois o limite já reserva), abre nova página
    if (y > topoRodape - 1) {
      doc.addPage();
      cabecalhoContinuacao();
    }
    let yc = topoRodape;
    clausulas.forEach((c) => {
      doc.setFillColor(...AZUL_CLARO);
      doc.rect(ML, yc, CW, c.altura, "F");
      doc.setFillColor(...AZUL);
      doc.rect(ML, yc, 1.4, c.altura, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      definirTexto(AZUL);
      doc.text(limparTexto(c.titulo), ML + 5, yc + PAD + 2.5);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.6);
      definirTexto(TEXTO);
      c.linhas.forEach((l, i) => doc.text(l, ML + 5, yc + PAD + lh(8) + 1 + 2.4 + i * lh(8.6)));
      yc += c.altura + GAP;
    });
  }

  // ----- numeração das páginas -----
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    definirTexto(CINZA);
    doc.text(`${limparTexto(ficha.loja.nome)}  -  Ordem de Serviço nº ${ficha.numero}  -  Página ${i} de ${total}`, W / 2, H - 5.5, {
      align: "center",
    });
  }

  return doc;
}

// ============================================================================
// Uso no navegador
// ============================================================================
export async function gerarPDFFicha(ficha: FichaOS, logo: LogoFicha | null = null): Promise<Blob> {
  const { jsPDF } = await import("jspdf"); // carregado só quando a ficha é gerada
  const doc = criarPDFFicha(jsPDF, ficha, logo);
  return doc.output("blob");
}

/**
 * Tenta carregar o logotipo (a primeira URL que funcionar) e converte para PNG.
 * Se nada carregar, devolve null e o PDF usa o "W" da marca.
 */
export async function carregarLogoFicha(urls: Array<string | null | undefined>): Promise<LogoFicha | null> {
  for (const url of urls) {
    if (!url) continue;
    try {
      const resp = await fetch(url);
      if (!resp.ok) continue;
      const blob = await resp.blob();
      if (!blob.type.startsWith("image/")) continue;
      const objUrl = URL.createObjectURL(blob);
      try {
        const img = await new Promise<HTMLImageElement>((res, rej) => {
          const i = new Image();
          i.onload = () => res(i);
          i.onerror = () => rej(new Error("imagem inválida"));
          i.src = objUrl;
        });
        const w = img.naturalWidth || 300;
        const h = img.naturalHeight || 300;
        const escala = Math.min(1, 600 / Math.max(w, h));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(w * escala);
        canvas.height = Math.round(h * escala);
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return { dataUrl: canvas.toDataURL("image/png"), proporcao: canvas.width / canvas.height };
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    } catch {
      continue;
    }
  }
  return null;
}
