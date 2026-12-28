/**
 * O MOTOR DO CALENDÁRIO: leva UMA publicação um passo adiante em cada conta.
 *
 * Facebook sai de uma vez. Instagram cria o contêiner, e só publica quando a Meta diz FINISHED — vídeo leva minutos,
 * então a publicação fica em "processando" e o cron seguinte volta nela. O resultado de cada conta é gravado assim
 * que sai (`gravar`): se o processo cair no meio, a volta não publica de novo o que já saiu.
 *
 * Pinterest sai de uma vez (pin de foto). Kwai não tem API: na hora marcada a conta vira `manual: "pendente"` e a
 * publicação fica `a_postar` até a pessoa marcar "postei". TikTok: o vídeo vai para a caixa de entrada do app (como o
 * contêiner do Instagram, acompanhado nos passos seguintes) e, quando chega lá, também fica `a_postar`.
 */
import { PinterestError, criarPin } from "@/lib/channels/pinterest/api";
import { TiktokError, enviarParaACaixa, estadoDoEnvio } from "@/lib/channels/tiktok/api";
import { GraphError, conteinerNoInstagram, estadoDoConteiner, publicarConteiner, publicarNoFacebook, type Fetch, type Midia } from "@/lib/channels/messenger/publicar";
import { PRAZO_DO_PROCESSAMENTO_MS, contaResolvida, statusFinal, type Formato, type Rede, type ResultadoDaConta, type StatusDaPublicacao } from "./regras";

export interface ContaParaPublicar {
  /** A linha de channel_sessions. */
  id: string;
  rede: Rede;
  /** A página (Facebook) ou a conta do Instagram. */
  ref: string;
  token: string;
  /** A conta existe mas não dá para publicar agora (ex.: o Pinterest pediu reconexão). */
  erro?: string;
}

export interface DetalhesDaPublicacao {
  pinterest?: { titulo?: string; link?: string; alt?: string } | null;
  pastas?: Record<string, string>;
}

export interface PublicacaoParaProcessar {
  id: string;
  formato: Formato;
  texto: string;
  midia: Midia | null;
  contas: string[];
  resultado: Record<string, ResultadoDaConta>;
  detalhes?: DetalhesDaPublicacao;
}

export interface DepsDoMotor {
  fetch: Fetch;
  agora: Date;
  /** Grava o resultado parcial (depois de cada conta). */
  gravar(resultado: Record<string, ResultadoDaConta>): Promise<void>;
}

const mensagem = (e: unknown): string =>
  (e instanceof GraphError || e instanceof PinterestError || e instanceof TiktokError ? e.detalhe : e instanceof Error ? e.message : String(e)).slice(0, 300);

async function pinNoPinterest(p: PublicacaoParaProcessar, c: ContaParaPublicar, d: DepsDoMotor): Promise<ResultadoDaConta> {
  const pasta = p.detalhes?.pastas?.[c.id];
  if (!pasta) return { rede: "pinterest", erro: "a pasta do Pinterest não foi escolhida" };
  if (p.midia?.tipo !== "imagem") return { rede: "pinterest", erro: "o pin precisa de uma foto" };
  const pin = await criarPin(d.fetch, c.token, {
    pasta,
    titulo: p.detalhes?.pinterest?.titulo ?? "",
    descricao: p.texto,
    link: p.detalhes?.pinterest?.link || null,
    alt: p.detalhes?.pinterest?.alt || null,
    imagem: p.midia.url,
  });
  return { rede: "pinterest", id: pin.id, link: pin.link };
}

async function passoDoInstagram(p: PublicacaoParaProcessar, c: ContaParaPublicar, atual: ResultadoDaConta | undefined, d: DepsDoMotor): Promise<ResultadoDaConta> {
  const base: ResultadoDaConta = { rede: "instagram" };
  let container = atual?.container;
  let desde = atual?.container_desde;
  if (!container) {
    container = await conteinerNoInstagram(d.fetch, { igId: c.ref, token: c.token, formato: p.formato, texto: p.texto, midia: p.midia! });
    desde = d.agora.toISOString();
    await d.gravar({ ...p.resultado, [c.id]: { ...base, container, container_desde: desde } });
  }
  const { estado, detalhe } = await estadoDoConteiner(d.fetch, container, c.token);
  if (estado === "FINISHED") return { ...base, ...(await publicarConteiner(d.fetch, { igId: c.ref, token: c.token, container })) };
  if (estado === "ERROR" || estado === "EXPIRED") return { ...base, erro: `o Instagram recusou a mídia${detalhe ? `: ${detalhe}` : ""}` };
  if (desde && d.agora.getTime() - new Date(desde).getTime() > PRAZO_DO_PROCESSAMENTO_MS) {
    return { ...base, erro: "o Instagram não terminou de processar o vídeo em 30 minutos" };
  }
  return { ...base, container, container_desde: desde };
}

async function passoDoTiktok(p: PublicacaoParaProcessar, c: ContaParaPublicar, atual: ResultadoDaConta | undefined, d: DepsDoMotor): Promise<ResultadoDaConta> {
  const base: ResultadoDaConta = { rede: "tiktok" };
  let container = atual?.container;
  let desde = atual?.container_desde;
  if (!container) {
    if (p.midia?.tipo !== "video") return { ...base, erro: "o TikTok precisa de um vídeo" };
    const res = await d.fetch(p.midia.url, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) return { ...base, erro: `não deu para ler o vídeo guardado (HTTP ${res.status})` };
    const video = new Uint8Array(await res.arrayBuffer());
    container = await enviarParaACaixa(d.fetch, c.token, video, /\.mov$/i.test(p.midia.url) ? "video/quicktime" : "video/mp4");
    desde = d.agora.toISOString();
    await d.gravar({ ...p.resultado, [c.id]: { ...base, container, container_desde: desde } });
  }
  const e = await estadoDoEnvio(d.fetch, c.token, container);
  if (e.estado === "na_caixa") return { ...base, manual: "pendente", caixa: true };
  if (e.estado === "publicado") return { ...base, id: e.id ?? container, link: e.id ? `https://www.tiktok.com/video/${e.id}` : null };
  if (e.estado === "falhou") return { ...base, erro: `o TikTok recusou o vídeo: ${e.motivo}` };
  if (desde && d.agora.getTime() - new Date(desde).getTime() > PRAZO_DO_PROCESSAMENTO_MS) {
    return { ...base, erro: "o TikTok não terminou de receber o vídeo em 30 minutos" };
  }
  return { ...base, container, container_desde: desde };
}

/** Um passo em cada conta ainda não resolvida. `contas` só traz as conexões vivas desta organização. */
export async function processarPublicacao(
  p: PublicacaoParaProcessar,
  contas: ReadonlyMap<string, ContaParaPublicar>,
  d: DepsDoMotor,
): Promise<{ status: StatusDaPublicacao; resultado: Record<string, ResultadoDaConta> }> {
  const resultado = { ...p.resultado };
  for (const id of p.contas) {
    if (contaResolvida(resultado[id])) continue;
    const c = contas.get(id);
    if (!c) {
      resultado[id] = { rede: resultado[id]?.rede ?? "facebook", erro: "a conta foi desconectada" };
    } else {
      try {
        resultado[id] = c.erro
          ? { rede: c.rede, erro: c.erro }
          : c.rede === "kwai"
          ? { rede: "kwai", manual: "pendente" }
          : c.rede === "pinterest"
          ? await pinNoPinterest(p, c, d)
          : c.rede === "tiktok"
          ? await passoDoTiktok({ ...p, resultado }, c, resultado[id], d)
          : c.rede === "facebook"
            ? { rede: "facebook", ...(await (async () => {
                const postId = await publicarNoFacebook(d.fetch, { pageId: c.ref, token: c.token, formato: p.formato, texto: p.texto, midia: p.midia });
                return { id: postId, link: `https://www.facebook.com/${postId}` };
              })()) }
            : await passoDoInstagram({ ...p, resultado }, c, resultado[id], d);
      } catch (e) {
        resultado[id] = { ...(resultado[id] ?? {}), rede: c.rede, erro: mensagem(e) };
      }
    }
    await d.gravar(resultado);
  }
  return { status: statusFinal(p.contas, resultado), resultado };
}
