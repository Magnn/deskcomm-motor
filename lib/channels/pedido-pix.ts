/**
 * O PEDIDO PIX — a cobrança que o canal oficial mostra como cartão de pagamento nativo ("Revisar e pagar",
 * "Copiar código Pix"), em vez de uma chave solta no texto.
 *
 * Pedido do dono em 15/12/2026, depois de o acassIA virar Provedor de Tecnologia: a chave em texto chegou a ser
 * marcada como golpe (13/12); o cartão da plataforma mostra o nome de quem recebe e o valor, dentro do próprio app.
 * Documentação: "Pagamentos com Pix fora do site" (Meta, 14/12/2026) — `order_details` com `pix_dynamic_code`.
 *
 * O formato aqui é agnóstico de canal: viaja em `metadata.pedido_pix` do envio, e quem traduz é o adapter. Canal
 * que não tem o cartão manda o corpo do balão como sempre (a chave), então nada se perde.
 *
 * Pura.
 */

export type TipoDaChaveDoPedido = "CPF" | "CNPJ" | "EMAIL" | "PHONE" | "EVP";

export interface PedidoPix {
  /** Único por cobrança; a plataforma usa para atualizar o status do pedido depois. Letras, números, `-` e `_`. */
  referencia: string;
  valorCentavos: number;
  /** O "copia e cola" (BR Code) da cobrança, com o valor. */
  codigo: string;
  /** Quem recebe, como aparece no banco. */
  titular: string;
  chave: string;
  tipoChave: TipoDaChaveDoPedido;
  /** O nome do produto, para o item do pedido. */
  produto: string;
}

const REFERENCIA = /^[A-Za-z0-9_-]{1,35}$/;
const TIPOS: readonly TipoDaChaveDoPedido[] = ["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"];

/** O tipo da chave como o pedido pede, a partir do nome que o sistema usa. `null` = tipo desconhecido. */
export function tipoDoPedido(tipo: string | null | undefined): TipoDaChaveDoPedido | null {
  switch (tipo) {
    case "CPF":
      return "CPF";
    case "CNPJ":
      return "CNPJ";
    case "E-mail":
      return "EMAIL";
    case "Celular":
      return "PHONE";
    case "Aleatória":
      return "EVP";
    default:
      return null;
  }
}

/** Uma referência aceita pela plataforma a partir de qualquer texto (ex.: a conversa + o instante). */
export function referenciaDoPedido(base: string): string {
  return base.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 35) || "pedido";
}

/** Lê o pedido de `metadata.pedido_pix`. Fora do formato = `null`: o envio segue como texto. */
export function lerPedidoPix(metadata: Record<string, unknown> | null | undefined): PedidoPix | null {
  const c = metadata?.pedido_pix as Record<string, unknown> | undefined;
  if (!c || typeof c !== "object") return null;
  const texto = (v: unknown, max: number) => (typeof v === "string" && v.trim() !== "" && v.length <= max ? v.trim() : null);
  const referencia = texto(c.referencia, 35);
  const codigo = texto(c.codigo, 512);
  const titular = texto(c.titular, 100);
  const chave = texto(c.chave, 100);
  const produto = texto(c.produto, 120) ?? "Pagamento";
  const valor = c.valor_centavos;
  const tipo = c.tipo_chave as TipoDaChaveDoPedido;
  if (!referencia || !REFERENCIA.test(referencia) || !codigo || !codigo.startsWith("000201") || !titular || !chave) return null;
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor <= 0 || !TIPOS.includes(tipo)) return null;
  return { referencia, valorCentavos: valor, codigo, titular, chave, tipoChave: tipo, produto };
}

/** O pedido no formato de `metadata.pedido_pix`. */
export function pedidoPixNoMetadata(p: PedidoPix): Record<string, unknown> {
  return {
    referencia: p.referencia,
    valor_centavos: p.valorCentavos,
    codigo: p.codigo,
    titular: p.titular,
    chave: p.chave,
    tipo_chave: p.tipoChave,
    produto: p.produto,
  };
}

/** Canais cujo transporte mostra o cartão de pagamento nativo. Os demais mandam o corpo do balão como texto. */
const PROVEDORES_COM_PEDIDO_PIX: ReadonlySet<string> = new Set(["meta_cloud"]);

export function canalTemPedidoPix(provider: string | null | undefined): boolean {
  return typeof provider === "string" && PROVEDORES_COM_PEDIDO_PIX.has(provider);
}

/**
 * O AVISO DE PAGO: no Pix copia e cola, só a empresa sabe que o dinheiro entrou, e o cartão segue "pendente" na
 * conversa até ela avisar (`order_status` com pagamento `captured`). Viaja em `metadata.status_do_pedido`.
 */
export interface StatusDoPedido {
  referencia: string;
}

export function lerStatusDoPedido(metadata: Record<string, unknown> | null | undefined): StatusDoPedido | null {
  const c = metadata?.status_do_pedido as Record<string, unknown> | undefined;
  const referencia = typeof c?.referencia === "string" ? c.referencia : null;
  return referencia && REFERENCIA.test(referencia) ? { referencia } : null;
}

/**
 * Qual cartão o pagamento confirma: o mais recente com o MESMO valor, entre os enviados (`mensagens` do mais novo
 * para o mais velho). Valor diferente não confirma nada: marcar como pago o cartão errado é pior que deixá-lo
 * pendente. Já confirmado (`confirmadas`) também não. Pura.
 */
export function pedidoParaConfirmar(
  mensagens: readonly { metadata: Record<string, unknown> | null }[],
  valorCentavos: number,
  confirmadas: ReadonlySet<string>,
): string | null {
  for (const m of mensagens) {
    const p = lerPedidoPix(m.metadata);
    if (p && p.valorCentavos === valorCentavos && !confirmadas.has(p.referencia)) return p.referencia;
  }
  return null;
}
