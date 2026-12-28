/**
 * A CHAVE BARRADA PELO BANCO — o app da pessoa marca a chave principal como golpe e não deixa pagar.
 *
 * Visto em 13/12/2026: depois de uma denúncia, os bancos passaram a mostrar "Alerta de golpe!" na chave de celular
 * do financeiro. Rosane ("A chave está com alerta de golpe", "o banco não libera") e Tere ("Travou, deu como golpe",
 * "banco deu aviso de golpista") queriam pagar e não conseguiram; a agente mandou a mesma chave de novo.
 *
 * Decisão do dono (13/12/2026): quando a chave do celular não der certo, a cobrança sai pelo Pix do provedor (Stripe),
 * que é outra conta e confirma sozinho. A regra: depois de a chave principal sair na conversa (últimos 7 dias), uma
 * fala da pessoa diz que o banco barrou ou alertou golpe → nesta conversa a chave deixa de ser a principal. Pura.
 */
import type { MensagemDoHistorico } from "@/lib/preco/pos-venda";

const BANCO_BARROU =
  /(alerta|aviso)s? de (golpe|golpista|fraude)|(deu|d[aá]|dando|t[aá] dando|est[aá] (dando|tanto)) (como )?golpe|chave (est[aá] |t[aá] )?com (alerta|aviso)|banco (n[aã]o (libera|deixa|aceita|autoriza)|(barrou|bloqueou|recusou|travou))|banco[^.!?\n]{0,30}(golpe|golpista|fraude)|(golpe|golpista|fraude)[^.!?\n]{0,30}banco|(chave|pix)[^.!?\n]{0,25}denunciad|denunciad[^.!?\n]{0,25}(chave|pix)/i;

const JANELA_MS = 7 * 24 * 3_600_000;

/** A fala diz que o banco barrou o Pix ou avisou golpe. */
export function bancoBarrouAChave(texto: string): boolean {
  return BANCO_BARROU.test(umEspaco(texto));
}

/** "Não  consigo  mandar" (espaços duplos do teclado, 18/12/2026): as regras contam com um espaço entre as palavras. */
const umEspaco = (texto: string): string => texto.replace(/\s+/g, " ");

/**
 * A chave principal (`chave`, como vai no balão) saiu para a pessoa e, depois disso, ela disse que o banco barrou.
 * `agora` limita a 7 dias, para uma reclamação antiga não tirar a chave para sempre.
 */
export function chaveBarradaNaConversa(mensagens: readonly MensagemDoHistorico[], chave: string | null, agora: Date): boolean {
  if (!chave) return false;
  const quando = (m: MensagemDoHistorico) => (m.sent_at ? Date.parse(m.sent_at) : Number.NaN);
  const recente = (m: MensagemDoHistorico) => {
    const t = quando(m);
    return Number.isNaN(t) || agora.getTime() - t <= JANELA_MS;
  };
  let chaveSaiu = false;
  for (const m of mensagens) {
    if (!recente(m)) continue;
    const corpo = m.body ?? "";
    if (m.direction === "outbound" && corpo.includes(chave)) chaveSaiu = true;
    else if (chaveSaiu && m.direction === "inbound" && bancoBarrouAChave(corpo)) return true;
  }
  return false;
}

/**
 * ELA NÃO CONSEGUE COM ESSA CHAVE (18/12/2026): "não tem outra chave pix?", "não consigo mandar o pix com esta chave",
 * "a chave não aparece". Não é o banco barrando, mas o efeito é o mesmo: com a mesma chave ela não paga, e a agente a
 * repetia ou pulava para o cartão. Pura.
 */
const NAO_DEU_COM_A_CHAVE =
  /\b(tem|t[eé]m|teria|manda|me (passa|manda|envia)|n[aã]o tem)\b[^.!?\n]{0,15}\boutra chave|outra (chave|forma de pag|op[cç][aã]o de pag)|n[aã]o (consigo|consegui|t[oô] conseguindo|estou conseguindo)\b[^.!?\n]{0,30}\b(chave|pix)\b|chave\b[^.!?\n]{0,20}\bn[aã]o (aparece|encontrad|localizad|funciona|vai|aceita|existe|deu)|\b(essa|esta)\b[^.!?\n]{0,10}\bn[aã]o (d[aá]|deu|vai|t[aá] dando|est[aá] dando) certo|n[aã]o (aceita|aceitou|foi|vai|deu)\b[^.!?\n]{0,20}\b(essa|esta|a) chave|n[aã]o (est[aá] |t[aá] )?(dando certo|funcionando)\b[^.!?\n]{0,15}\b(essa|esta|a|com essa|com esta|com a) chave/i;

export function naoDeuComAChave(texto: string): boolean {
  return NAO_DEU_COM_A_CHAVE.test(umEspaco(texto));
}

/**
 * A chave (`chave`, como vai no balão) foi RECUSADA nesta conversa, nos últimos 7 dias. É a régua da troca para a
 * chave reserva (e, sem reserva, para o provedor).
 *
 * - O banco barrou ou alertou golpe depois de a chave sair → recusada na hora: repetir chave marcada como golpe não
 *   adianta (13/12/2026).
 * - "Não consigo com essa chave", "tem outra chave?" → só na SEGUNDA vez. A primeira marca; a agente repete a mesma
 *   chave com o copia e cola (`pix-que-nao-colou.ts`); se a pessoa reclamar de novo DEPOIS dessa repetição, aí troca.
 *   Decisão do dono em 21/12/2026: "ela repete o cnpj, e depois envia outra caso a cliente ainda não conseguiu".
 *   Visto no mesmo dia: Glaci disse "tem outra chave? chave não localizada" e no turno seguinte já recebeu a chave do
 *   celular (marcada como golpe desde 13/12); o problema era só que ela não sabia colar o código.
 */
export function chaveRecusadaNaConversa(mensagens: readonly MensagemDoHistorico[], chave: string | null, agora: Date): boolean {
  if (!chave) return false;
  let chaveSaiu = false;
  let reclamou = false;
  let repetiu = false;
  for (const m of mensagens) {
    const t = m.sent_at ? Date.parse(m.sent_at) : Number.NaN;
    if (!Number.isNaN(t) && agora.getTime() - t > JANELA_MS) continue;
    const corpo = m.body ?? "";
    if (m.direction === "outbound" && corpo.includes(chave)) {
      chaveSaiu = true;
      if (reclamou) repetiu = true;
    } else if (chaveSaiu && m.direction === "inbound") {
      if (bancoBarrouAChave(corpo)) return true;
      if (naoDeuComAChave(corpo)) {
        if (repetiu) return true;
        reclamou = true;
      }
    }
  }
  return false;
}
