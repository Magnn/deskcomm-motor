/**
 * O PDF DO RELATÓRIO DE ANÚNCIOS — capa, resumo com a leitura, evolução, campanhas, peças, anúncios,
 * público e momento, vendas no atendimento e as notas de método. Renderizado para Buffer com
 * `@react-pdf/renderer`, sem navegador.
 *
 * A marca é a da organização que gera (`marcaDaSaida`): é ela quem entrega o relatório ao cliente
 * dela. Cores em hex de propósito: `var()` e `oklch()` somem em silêncio nesta biblioteca (ver
 * `lib/lgpd/pdf-renderer.tsx`). Fontes embutidas (Helvetica), que cobrem o português.
 */
import { Document, Image, Page, Rect, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import React from "react";

import { NOME_DO_RESULTADO } from "./metricas";
import { decimal, dinheiro, inteiro, type Fatia, type LinhaComMetricas, type Relatorio } from "./montar";

/** "1 compra", "38 compras". */
const plural = (n: number, um: string, varios: string): string => `${inteiro(n)} ${n === 1 ? um : varios}`;
import type { ImagemLida } from "./pecas";

const TINTA = "#16151c";
const TEXTO = "#2b2a33";
const SUAVE = "#6e6c78";
const LINHA = "#e6e3ec";
const FUNDO = "#f7f6fa";

export interface MarcaDoRelatorio {
  nome: string;
  /** Razão social e CNPJ de quem entrega, quando a organização os tem. */
  razaoSocial: string | null;
  cnpj: string | null;
  accent: string;
  logo: { data: Buffer; format: "png" | "jpg" } | null;
}

export interface OpcoesDoPdf {
  /** Para quem é o relatório (o cliente final), digitado por quem gera. */
  para: string | null;
  geradoEm: Date;
  /** Seções que não puderam ser lidas, para a nota de método dizer o que falta. */
  ausentes: readonly string[];
}

function estilos(accent: string) {
  return StyleSheet.create({
    capa: { backgroundColor: TINTA, padding: 52, color: "#ffffff", fontFamily: "Helvetica" },
    logo: { maxWidth: 150, maxHeight: 60, objectFit: "contain" },
    sobreCapa: { color: accent, fontFamily: "Helvetica-Bold", fontSize: 8.5, letterSpacing: 2.4, textTransform: "uppercase", marginTop: 150 },
    tituloCapa: { fontFamily: "Helvetica-Bold", fontSize: 34, lineHeight: 1.2, marginTop: 14 },
    paraCapa: { fontSize: 15, color: "#d9d7e3", marginTop: 14 },
    fioCapa: { width: 56, height: 3, backgroundColor: accent, marginVertical: 26 },
    dadoCapa: { fontSize: 10.5, color: "#c9c6d6", marginBottom: 5 },
    peCapa: { position: "absolute", left: 52, right: 52, bottom: 44, fontSize: 8.5, color: "#9e9bad", lineHeight: 1.45 },
    pagina: { backgroundColor: "#ffffff", paddingTop: 44, paddingBottom: 54, paddingHorizontal: 40, fontFamily: "Helvetica", fontSize: 9, color: TEXTO },
    olho: { color: accent, fontFamily: "Helvetica-Bold", fontSize: 7.5, letterSpacing: 2, textTransform: "uppercase" },
    h2: { fontFamily: "Helvetica-Bold", fontSize: 20, lineHeight: 1.25, color: TINTA, marginTop: 4, marginBottom: 6 },
    sub: { color: SUAVE, fontSize: 9, lineHeight: 1.4, marginBottom: 14 },
    h3: { fontFamily: "Helvetica-Bold", fontSize: 11.5, lineHeight: 1.3, color: TINTA, marginTop: 14, marginBottom: 6 },
    grade: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
    kpi: { width: "25%", padding: 4 },
    kpiCaixa: { backgroundColor: FUNDO, borderRadius: 6, padding: 9, minHeight: 58 },
    kpiDestaque: { backgroundColor: TINTA, borderRadius: 6, padding: 9, minHeight: 58 },
    kpiRotulo: { fontSize: 6.8, color: SUAVE, textTransform: "uppercase", letterSpacing: 1 },
    kpiRotuloClaro: { fontSize: 6.8, color: "#b9b6c8", textTransform: "uppercase", letterSpacing: 1 },
    kpiValor: { fontFamily: "Helvetica-Bold", fontSize: 14, lineHeight: 1.25, color: TINTA, marginTop: 4 },
    kpiValorClaro: { fontFamily: "Helvetica-Bold", fontSize: 14, lineHeight: 1.25, color: "#ffffff", marginTop: 4 },
    kpiNota: { fontSize: 6.8, color: SUAVE, marginTop: 2 },
    leitura: { borderLeftWidth: 3, borderLeftColor: accent, backgroundColor: FUNDO, padding: 12, marginTop: 12, borderRadius: 4 },
    frase: { flexDirection: "row", marginBottom: 5 },
    fraseTexto: { flex: 1, fontSize: 9, lineHeight: 1.45 },
    ponto: { width: 10, fontSize: 9, lineHeight: 1.45, color: accent, fontFamily: "Helvetica-Bold" },
    tabela: { borderTopWidth: 1, borderTopColor: TINTA },
    cab: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: TINTA, paddingVertical: 4, backgroundColor: "#ffffff" },
    cabTexto: { fontFamily: "Helvetica-Bold", fontSize: 6.8, color: TINTA, textTransform: "uppercase" },
    linha: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINHA, paddingVertical: 3.2 },
    celula: { fontSize: 7.6, lineHeight: 1.3, paddingRight: 4 },
    pecas: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -5 },
    peca: { width: "50%", padding: 5 },
    pecaCaixa: { borderWidth: 1, borderColor: LINHA, borderRadius: 6, padding: 8, flexDirection: "row" },
    pecaImagem: { width: 78, height: 78, objectFit: "cover", borderRadius: 4, marginRight: 9, backgroundColor: FUNDO },
    pecaSemImagem: { width: 78, height: 78, borderRadius: 4, marginRight: 9, backgroundColor: FUNDO },
    pecaNome: { fontFamily: "Helvetica-Bold", fontSize: 8.5, color: TINTA, marginBottom: 3 },
    pecaDado: { fontSize: 7.4, lineHeight: 1.3, color: TEXTO, marginBottom: 1.5 },
    nota: { fontSize: 8, color: SUAVE, marginBottom: 6, lineHeight: 1.45 },
    rodapeNome: { position: "absolute", left: 40, bottom: 22, fontSize: 7, color: SUAVE },
    rodapePagina: { position: "absolute", left: 300, right: 40, bottom: 22, textAlign: "right", fontSize: 7, color: SUAVE },
    legenda: { fontSize: 7, color: SUAVE, marginTop: 3 },
  });
}

type Estilos = ReturnType<typeof estilos>;

interface Coluna {
  titulo: string;
  flex: number;
  direita?: boolean;
}

function Tabela({ s, colunas, linhas }: { s: Estilos; colunas: Coluna[]; linhas: string[][] }) {
  return (
    <View style={s.tabela}>
      <View style={s.cab} fixed>
        {colunas.map((c, i) => (
          <Text key={i} style={[s.cabTexto, { flex: c.flex, textAlign: c.direita ? "right" : "left", paddingRight: 4 }]}>
            {c.titulo}
          </Text>
        ))}
      </View>
      {linhas.map((l, i) => (
        <View key={i} style={s.linha} wrap={false}>
          {l.map((v, j) => (
            <Text key={j} style={[s.celula, { flex: colunas[j]!.flex, textAlign: colunas[j]!.direita ? "right" : "left" }]}>
              {v}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Barras verticais simples: uma série, valores já em número. */
function Barras({ valores, rotulos, cor, altura = 90 }: { valores: number[]; rotulos: string[]; cor: string; altura?: number }) {
  const largura = 515;
  const maior = Math.max(1, ...valores);
  const passo = largura / Math.max(1, valores.length);
  const barra = Math.max(1, passo * 0.68);
  const aCada = Math.max(1, Math.ceil(valores.length / 16));
  return (
    <View>
      <Svg width={largura} height={altura}>
        <Rect x={0} y={altura - 0.5} width={largura} height={0.5} fill={LINHA} />
        {valores.map((v, i) => {
          const h = (v / maior) * (altura - 4);
          return <Rect key={i} x={i * passo + (passo - barra) / 2} y={altura - h} width={barra} height={h} fill={cor} />;
        })}
      </Svg>
      <View style={{ flexDirection: "row", width: largura }}>
        {rotulos.map((r, i) => (
          <Text key={i} style={{ width: passo, fontSize: 5.8, color: SUAVE, textAlign: "center" }}>
            {i % aCada === 0 ? r : ""}
          </Text>
        ))}
      </View>
    </View>
  );
}

// O número da página é texto de `render`, e nesta biblioteca ele SOME quando herda `lineHeight` da
// página (medido em 20/12/2026: com `lineHeight` no estilo da Page, o rodapé saía sem número). Por
// isso a Page não declara `lineHeight`: cada texto que quebra linha declara o seu.
function Rodape({ s, marca }: { s: Estilos; marca: MarcaDoRelatorio }) {
  return (
    <>
      <Text style={s.rodapeNome} fixed>
        {marca.nome}
      </Text>
      <Text style={s.rodapePagina} fixed render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
    </>
  );
}

function Kpi({ s, rotulo, valor, nota, destaque }: { s: Estilos; rotulo: string; valor: string; nota?: string; destaque?: boolean }) {
  return (
    <View style={s.kpi}>
      <View style={destaque ? s.kpiDestaque : s.kpiCaixa}>
        <Text style={destaque ? s.kpiRotuloClaro : s.kpiRotulo}>{rotulo}</Text>
        <Text style={destaque ? s.kpiValorClaro : s.kpiValor}>{valor}</Text>
        {nota ? <Text style={s.kpiNota}>{nota}</Text> : null}
      </View>
    </View>
  );
}

const dataBr = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function linhasDeMetricas(xs: readonly LinhaComMetricas[], r: Relatorio): string[][] {
  const $ = (c: number | null) => dinheiro(c, r.conta.moeda);
  return xs.map((x) => [
    x.nome,
    $(x.m.gastoCents),
    `${decimal(x.fatiaPct, 1)}%`,
    inteiro(x.m.impressoes),
    inteiro(x.m.cliquesNoLink),
    x.d.ctrPct === null ? "—" : `${decimal(x.d.ctrPct, 2)}%`,
    $(x.d.cpmCents),
    inteiro(x.m[r.resultado]),
    $(x.d.custoPorResultadoCents),
  ]);
}

function colunasDeMetricas(r: Relatorio): Coluna[] {
  const nome = NOME_DO_RESULTADO[r.resultado];
  return [
    { titulo: "Nome", flex: 3.4 },
    { titulo: "Gasto", flex: 1.2, direita: true },
    { titulo: "Fatia", flex: 0.7, direita: true },
    { titulo: "Impressões", flex: 1.1, direita: true },
    { titulo: "Cliques", flex: 0.9, direita: true },
    { titulo: "CTR", flex: 0.7, direita: true },
    { titulo: "CPM", flex: 1, direita: true },
    { titulo: nome.varios, flex: 1, direita: true },
    { titulo: "Custo cada", flex: 1.1, direita: true },
  ];
}

function linhasDeFatias(xs: readonly Fatia[], r: Relatorio): string[][] {
  const $ = (c: number | null) => dinheiro(c, r.conta.moeda);
  return xs.map((f) => [f.chave.charAt(0).toUpperCase() + f.chave.slice(1), $(f.m.gastoCents), `${decimal(f.fatiaPct, 1)}%`, inteiro(f.m.impressoes), inteiro(f.m[r.resultado]), $(f.custoPorResultadoCents)]);
}

function colunasDeFatias(r: Relatorio, primeira: string): Coluna[] {
  return [
    { titulo: primeira, flex: 2.4 },
    { titulo: "Gasto", flex: 1.2, direita: true },
    { titulo: "Fatia", flex: 0.8, direita: true },
    { titulo: "Impressões", flex: 1.1, direita: true },
    { titulo: NOME_DO_RESULTADO[r.resultado].varios, flex: 1, direita: true },
    { titulo: "Custo cada", flex: 1.1, direita: true },
  ];
}

function Cabecalho({ s, olho, titulo, sub }: { s: Estilos; olho: string; titulo: string; sub?: string }) {
  return (
    <View>
      <Text style={s.olho}>{olho}</Text>
      <Text style={s.h2}>{titulo}</Text>
      {sub ? <Text style={s.sub}>{sub}</Text> : <View style={{ height: 10 }} />}
    </View>
  );
}

const TETO_DE_PECAS = 24;
const TETO_DE_ANUNCIOS = 60;

function RelatorioDeAnuncios({ r, marca, imagens, opcoes }: { r: Relatorio; marca: MarcaDoRelatorio; imagens: ReadonlyMap<string, ImagemLida>; opcoes: OpcoesDoPdf }) {
  const s = estilos(marca.accent);
  const nome = NOME_DO_RESULTADO[r.resultado];
  const $ = (c: number | null) => dinheiro(c, r.conta.moeda);
  const periodo = `${dataBr(r.periodo.de)} a ${dataBr(r.periodo.ate)}`;
  const nomeDaConta = r.conta.nome ?? r.conta.id;

  return (
    <Document title={`Relatório de anúncios — ${nomeDaConta} — ${periodo}`} author={marca.nome} creator={marca.nome}>
      <Page size="A4" style={s.capa}>
        {marca.logo ? <Image src={marca.logo} style={s.logo} /> : <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 14 }}>{marca.nome}</Text>}
        <Text style={s.sobreCapa}>Relatório de anúncios · Meta</Text>
        <Text style={s.tituloCapa}>{opcoes.para ?? nomeDaConta}</Text>
        {opcoes.para ? <Text style={s.paraCapa}>Conta {nomeDaConta}</Text> : null}
        <View style={s.fioCapa} />
        <Text style={s.dadoCapa}>Período: {periodo} ({r.dias} {r.dias === 1 ? "dia" : "dias"})</Text>
        <Text style={s.dadoCapa}>Investimento: {$(r.total.gastoCents)}{r.impostoCents !== null ? ` + ${$(r.impostoCents)} de imposto` : ""}</Text>
        <Text style={s.dadoCapa}>Resultado principal: {inteiro(r.total[r.resultado])} {nome.varios}</Text>
        <View style={s.peCapa}>
          <Text>Preparado por {marca.razaoSocial ?? marca.nome}{marca.cnpj ? ` · CNPJ ${marca.cnpj}` : ""}</Text>
          <Text>Gerado em {opcoes.geradoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} com dados da Meta{r.vendas ? " e do atendimento" : ""}.</Text>
        </View>
      </Page>

      <Page size="A4" style={s.pagina}>
        <Cabecalho s={s} olho="01 · Resumo" titulo="O período em números" sub={`${nomeDaConta} · ${periodo}`} />
        <View style={s.grade}>
          <Kpi s={s} destaque rotulo="Investimento" valor={$(r.total.gastoCents)} nota={r.impostoCents !== null ? `+ ${$(r.impostoCents)} de imposto` : `${$(Math.round(r.total.gastoCents / Math.max(1, r.dias)))} por dia`} />
          <Kpi s={s} destaque rotulo={nome.varios} valor={inteiro(r.total[r.resultado])} nota={`${$(r.totalDerivadas.custoPorResultadoCents)} cada`} />
          {r.vendas ? (
            <Kpi s={s} destaque rotulo="Vendas registradas" valor={$(r.vendas.receitaCents)} nota={`${inteiro(r.vendas.compradores)} compradores`} />
          ) : (
            <Kpi s={s} destaque rotulo="Valor das compras" valor={$(r.total.valorDeComprasCents)} nota={`${plural(r.total.compras, "compra", "compras")}, pela Meta`} />
          )}
          {/* Sem vendas registradas, o retorno sai do valor de compras que a Meta atribuiu — com o nome dizendo isso. */}
          {r.vendas || r.total.valorDeComprasCents === 0 ? (
            <Kpi
              s={s}
              destaque
              rotulo="Retorno"
              valor={r.vendas && r.total.gastoCents > 0 ? `${decimal(r.vendas.receitaCents / r.total.gastoCents, 2)}×` : "—"}
              nota={r.vendas ? "vendas ÷ investimento" : "sem vendas registradas"}
            />
          ) : (
            <Kpi
              s={s}
              destaque
              rotulo="Retorno (Meta)"
              valor={r.total.gastoCents > 0 ? `${decimal(r.total.valorDeComprasCents / r.total.gastoCents, 2)}×` : "—"}
              nota="compras da Meta ÷ investimento"
            />
          )}
          <Kpi s={s} rotulo="Impressões" valor={inteiro(r.total.impressoes)} />
          <Kpi s={s} rotulo="Alcance" valor={inteiro(r.total.alcance)} nota={r.totalDerivadas.frequencia !== null ? `frequência ${decimal(r.totalDerivadas.frequencia, 1)}` : undefined} />
          <Kpi s={s} rotulo="Cliques no link" valor={inteiro(r.total.cliquesNoLink)} nota={r.totalDerivadas.ctrPct !== null ? `CTR ${decimal(r.totalDerivadas.ctrPct, 2)}%` : undefined} />
          <Kpi s={s} rotulo="CPM" valor={$(r.totalDerivadas.cpmCents)} nota="custo por mil impressões" />
          {/* Conversas já está no card de destaque quando é o resultado principal: não repetir. */}
          {r.resultado !== "conversas" ? (
            <Kpi s={s} rotulo="Conversas" valor={inteiro(r.total.conversas)} />
          ) : r.vendas ? (
            <Kpi s={s} rotulo="Compras (Meta)" valor={inteiro(r.total.compras)} nota={$(r.total.valorDeComprasCents)} />
          ) : (
            <Kpi s={s} rotulo="Cliques (todos)" valor={inteiro(r.total.cliques)} />
          )}
          <Kpi s={s} rotulo="Cadastros" valor={inteiro(r.total.cadastros)} />
          <Kpi s={s} rotulo="Engajamento" valor={inteiro(r.total.engajamento)} />
          <Kpi s={s} rotulo="Vídeo: ThruPlays" valor={inteiro(r.total.thruplays)} nota={`${inteiro(r.total.visualizacoesDeVideo)} reproduções`} />
        </View>
        <Text style={s.h3}>Leitura</Text>
        <View style={s.leitura}>
          {r.leitura.map((f, i) => (
            <View key={i} style={s.frase}>
              <Text style={s.ponto}>•</Text>
              <Text style={s.fraseTexto}>{f}</Text>
            </View>
          ))}
        </View>
        <Rodape s={s} marca={marca} />
      </Page>

      {r.porDia.length > 0 && (
        <Page size="A4" style={s.pagina}>
          <Cabecalho s={s} olho="02 · Evolução" titulo="Dia a dia" sub="Investimento e resultado em cada dia do período, no fuso da conta." />
          <Text style={s.h3}>Investimento por dia</Text>
          <Barras valores={r.porDia.map((d) => d.m.gastoCents)} rotulos={r.porDia.map((d) => d.chave.slice(8, 10) + "/" + d.chave.slice(5, 7))} cor={TINTA} />
          <Text style={s.h3}>{nome.varios[0]!.toUpperCase() + nome.varios.slice(1)} por dia</Text>
          <Barras valores={r.porDia.map((d) => d.m[r.resultado])} rotulos={r.porDia.map((d) => d.chave.slice(8, 10) + "/" + d.chave.slice(5, 7))} cor={marca.accent} />
          <Text style={s.h3}>Tabela diária</Text>
          <Tabela s={s} colunas={colunasDeFatias(r, "Dia")} linhas={linhasDeFatias(r.porDia.map((d) => ({ ...d, chave: dataBr(d.chave) })), r)} />
          <Rodape s={s} marca={marca} />
        </Page>
      )}

      {r.campanhas.length > 0 && (
        <Page size="A4" style={s.pagina}>
          <Cabecalho s={s} olho="03 · Campanhas" titulo="Onde a verba foi" sub={`${r.campanhas.length} campanhas com veiculação, da que mais gastou para a que menos gastou.`} />
          <Tabela s={s} colunas={colunasDeMetricas(r)} linhas={linhasDeMetricas(r.campanhas, r)} />
          {r.conjuntos.length > 0 && (
            <>
              <Text style={s.h3}>Conjuntos de anúncios</Text>
              <Tabela s={s} colunas={colunasDeMetricas(r)} linhas={linhasDeMetricas(r.conjuntos, r)} />
            </>
          )}
          <Rodape s={s} marca={marca} />
        </Page>
      )}

      {r.pecas.length > 0 && (
        <Page size="A4" style={s.pagina}>
          <Cabecalho
            s={s}
            olho="04 · Peças"
            titulo="O que cada criativo entregou"
            sub={`Anúncios que usam a mesma peça foram somados: ${inteiro(r.anuncios.length)} anúncios viraram ${inteiro(r.pecas.length)} peças.`}
          />
          <View style={s.pecas}>
            {r.pecas.slice(0, TETO_DE_PECAS).map((p) => {
              const img = imagens.get(p.anuncioDaImagem);
              return (
                <View key={p.id} style={s.peca} wrap={false}>
                  <View style={s.pecaCaixa}>
                    {img ? <Image src={{ data: img.bytes, format: img.formato }} style={s.pecaImagem} /> : <View style={s.pecaSemImagem} />}
                    <View style={{ flex: 1 }}>
                      <Text style={s.pecaNome}>{p.nome}</Text>
                      <Text style={s.pecaDado}>Gasto {$(p.m.gastoCents)} ({decimal(p.fatiaPct, 1)}%)</Text>
                      <Text style={s.pecaDado}>{plural(p.m[r.resultado], nome.um, nome.varios)} · {$(p.d.custoPorResultadoCents)} cada</Text>
                      <Text style={s.pecaDado}>{inteiro(p.m.impressoes)} impressões · CTR {p.d.ctrPct === null ? "—" : `${decimal(p.d.ctrPct, 2)}%`}</Text>
                      {p.m.thruplays > 0 ? <Text style={s.pecaDado}>{inteiro(p.m.thruplays)} ThruPlays</Text> : null}
                      <Text style={[s.pecaDado, { color: SUAVE }]}>{p.anuncios} {p.anuncios === 1 ? "anúncio" : "anúncios"}</Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
          {r.pecas.length > TETO_DE_PECAS ? <Text style={s.legenda}>Mais {r.pecas.length - TETO_DE_PECAS} peças na planilha de peças.</Text> : null}
          <Rodape s={s} marca={marca} />
        </Page>
      )}

      {r.anuncios.length > 0 && (
        <Page size="A4" style={s.pagina}>
          <Cabecalho s={s} olho="05 · Anúncios" titulo="Cada anúncio" sub={r.anuncios.length > TETO_DE_ANUNCIOS ? `Os ${TETO_DE_ANUNCIOS} que mais gastaram, de ${r.anuncios.length}. A lista inteira está na planilha de anúncios.` : `${r.anuncios.length} anúncios com veiculação.`} />
          <Tabela s={s} colunas={colunasDeMetricas(r)} linhas={linhasDeMetricas(r.anuncios.slice(0, TETO_DE_ANUNCIOS), r)} />
          <Rodape s={s} marca={marca} />
        </Page>
      )}

      {(r.porIdadeGenero.length > 0 || r.porPlataforma.length > 0 || r.porHora.length > 0) && (
        <Page size="A4" style={s.pagina}>
          <Cabecalho s={s} olho="06 · Público e momento" titulo="Quem respondeu, onde e quando" />
          {r.porIdadeGenero.length > 0 && (
            <>
              <Text style={s.h3}>Idade e gênero</Text>
              <Tabela s={s} colunas={colunasDeFatias(r, "Público")} linhas={linhasDeFatias(r.porIdadeGenero, r)} />
            </>
          )}
          {r.porPlataforma.length > 0 && (
            <>
              <Text style={s.h3}>Plataforma</Text>
              <Tabela s={s} colunas={colunasDeFatias(r, "Plataforma")} linhas={linhasDeFatias(r.porPlataforma, r)} />
            </>
          )}
          {r.porDiaDaSemana.length > 0 && (
            <>
              <Text style={s.h3}>Dia da semana</Text>
              <Tabela s={s} colunas={colunasDeFatias(r, "Dia")} linhas={linhasDeFatias(r.porDiaDaSemana, r)} />
            </>
          )}
          {r.porHora.length > 0 && (
            <View wrap={false}>
              <Text style={s.h3}>{nome.varios[0]!.toUpperCase() + nome.varios.slice(1)} por hora do dia</Text>
              <Barras valores={Array.from({ length: 24 }, (_, h) => r.porHora.find((f) => f.chave === String(h))?.m[r.resultado] ?? 0)} rotulos={Array.from({ length: 24 }, (_, h) => `${h}h`)} cor={marca.accent} altura={80} />
              <Text style={s.legenda}>Hora no fuso da conta{r.conta.fuso ? ` (${r.conta.fuso})` : ""}.</Text>
            </View>
          )}
          <Rodape s={s} marca={marca} />
        </Page>
      )}

      {r.vendas && r.vendas.linhas.length > 0 && (
        <Page size="A4" style={s.pagina}>
          <Cabecalho s={s} olho="07 · Vendas" titulo="Do anúncio ao pagamento" sub="Contatos que chegaram pelos anúncios e o que compraram, segundo o atendimento — não segundo a Meta." />
          <Tabela
            s={s}
            colunas={[
              { titulo: "Anúncio", flex: 3.2 },
              { titulo: "Contatos", flex: 0.9, direita: true },
              { titulo: "Compraram", flex: 0.9, direita: true },
              { titulo: "Vendas", flex: 1.2, direita: true },
              { titulo: "Gasto", flex: 1.2, direita: true },
              { titulo: "Retorno", flex: 0.9, direita: true },
            ]}
            linhas={r.vendas.linhas.map((v) => [v.nome, inteiro(v.leads), inteiro(v.compradores), $(v.receitaCents), $(v.gastoCents), v.retorno === null ? "—" : `${decimal(v.retorno, 2)}×`])}
          />
          <Rodape s={s} marca={marca} />
        </Page>
      )}

      <Page size="A4" style={s.pagina}>
        <Cabecalho s={s} olho="Notas" titulo="Como ler este relatório" />
        <Text style={s.nota}>Os números de veiculação vêm da Meta, lidos no momento da geração, no fuso da conta{r.conta.fuso ? ` (${r.conta.fuso})` : ""}. A Meta reprocessa os últimos dias: um relatório gerado de novo pode mudar um pouco.</Text>
        <Text style={s.nota}>O resultado principal ({nome.varios}) é o que esta conta mais produziu no período, na ordem compra, conversa, cadastro, clique no link. Custo por resultado é o gasto dividido por ele; sem resultado, não há custo e o campo aparece como "—".</Text>
        <Text style={s.nota}>Alcance é de pessoas únicas e não soma entre campanhas: o alcance do resumo é o da conta inteira, lido direto da Meta.</Text>
        {r.impostoPct !== null ? <Text style={s.nota}>O imposto usa o percentual informado por quem gerou o relatório ({decimal(r.impostoPct, 2)}%), aplicado sobre o valor gasto. Confira na central de cobrança da Meta o valor exato de cada fatura.</Text> : null}
        <Text style={s.nota}>Peças: anúncios com o mesmo criativo, ou com miniaturas praticamente idênticas, foram somados numa peça só. Um anúncio sem miniatura legível aparece como peça própria.</Text>
        {r.vendas ? <Text style={s.nota}>Vendas: contatos do atendimento que chegaram por um anúncio desta conta e o que pagaram no período, como registrado no sistema. A Meta atribui compras pelo modelo dela; os dois números podem divergir.</Text> : null}
        {opcoes.ausentes.length > 0 ? <Text style={s.nota}>Seções que a Meta não devolveu nesta geração e ficaram de fora: {opcoes.ausentes.join(", ")}.</Text> : null}
        <Rodape s={s} marca={marca} />
      </Page>
    </Document>
  );
}

export async function gerarPdfDoRelatorio(r: Relatorio, marca: MarcaDoRelatorio, imagens: ReadonlyMap<string, ImagemLida>, opcoes: OpcoesDoPdf): Promise<Buffer> {
  return renderToBuffer(<RelatorioDeAnuncios r={r} marca={marca} imagens={imagens} opcoes={opcoes} />);
}
