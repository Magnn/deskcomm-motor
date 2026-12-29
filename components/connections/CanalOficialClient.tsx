"use client";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useConnectOfficialChannel,
  useOfficialChannel,
  usePedirCelularDeNovo,
  useRegistrarWebhookOficial,
  type EstadoDoCelularNaTela,
} from "@/hooks/channels/useOfficialChannel";
import { copyToClipboard } from "@/lib/clipboard";
import { useT } from "@/hooks/i18n/useT";
import { ChannelAiAccess } from "./ChannelAiAccess";
import { ConectarComFacebook } from "./ConectarComFacebook";
import { ParaIntegrar } from "./ParaIntegrar";
import { CampoDeChave } from "@/components/ui/campo-de-chave";

/** Campo somente-leitura com botão de copiar — o que o operador cola na Meta. */
function ParaColar({
  rotulo,
  valor,
  semValor,
}: {
  rotulo: string;
  valor: string | null;
  /** O que dizer quando não há valor para mostrar — que nem sempre é "falta configurar". */
  semValor?: React.ReactNode;
}) {
  const t = useT();
  if (!valor) {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {rotulo}
        </span>
        {semValor}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {rotulo}
      </span>
      <div className="flex items-center gap-2">
        <code className="flex-1 overflow-x-auto rounded-md bg-muted px-2 py-1.5 text-xs">{valor}</code>
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            await copyToClipboard(valor);
            toast.success(t("Copiado."));
          }}
        >
          {t("Copiar")}
        </Button>
      </div>
    </div>
  );
}

/**
 * O formulário dos três valores colados. Onde o login do Facebook existe, ele
 * fica recolhido: continua sendo o caminho de quem já tem um token de usuário
 * do sistema em mãos, mas deixa de ser o que a tela pede primeiro.
 */
function FormularioColado({
  recolhido,
  conectado,
  children,
}: {
  recolhido: boolean;
  conectado: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
  if (!recolhido) {
    return (
      <Card className="p-4">
        <h2 className="font-medium">{conectado ? t("Trocar credencial") : t("Conectar canal oficial")}</h2>
        {children}
      </Card>
    );
  }
  return (
    <Card className="p-4">
      <details data-testid="formulario-colado">
        <summary className="cursor-pointer text-sm font-medium">
          {t("Conectar colando o ID do número, o ID da conta e o token")}
        </summary>
        {children}
      </details>
    </Card>
  );
}

/**
 * Coexistência: a agenda e o histórico do aplicativo do celular. A Meta aceita
 * o pedido uma vez e só nas 24 h seguintes à conexão; recusa não gasta o
 * pedido, então enquanto houver prazo a tela oferece pedir de novo.
 */
function CelularDoNumero({ estado }: { estado: EstadoDoCelularNaTela | null }) {
  const t = useT();
  const pedir = usePedirCelularDeNovo();
  const rotulo = (d: EstadoDoCelularNaTela["agenda"]) =>
    d === "falhou" ? t("não veio") : t("pedido à Meta");
  const falta = !estado || estado.agenda === "falhou" || estado.historico === "falhou";

  if (!estado) {
    return (
      <Card className="p-4" data-testid="celular-do-numero">
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            {t("Número também no aplicativo do celular? Trazer a agenda e as conversas")}
          </summary>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("Vale só para número conectado em coexistência, até 24 horas depois de conectar. Os contatos entram no CRM e as conversas dos últimos 180 dias aparecem no histórico, sem abrir atendimento.")}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-2"
            onClick={() => pedir.mutate()}
            disabled={pedir.isPending}
          >
            {pedir.isPending ? t("Pedindo…") : t("Pedir agenda e conversas")}
          </Button>
        </details>
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-2 p-4" data-testid="celular-do-numero">
      <h2 className="font-medium">{t("Agenda e conversas do celular")}</h2>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>{t("Agenda:")}</span>
        <Badge variant={estado.agenda === "falhou" ? "destructive" : "outline"}>{rotulo(estado.agenda)}</Badge>
        <span>{t("Conversas:")}</span>
        <Badge variant={estado.historico === "falhou" ? "destructive" : "outline"}>{rotulo(estado.historico)}</Badge>
      </div>
      {falta && estado.motivo ? (
        <p className="text-sm text-muted-foreground">
          {t("Motivo da Meta:")} {estado.motivo}
        </p>
      ) : null}
      {!falta ? (
        <p className="text-sm text-muted-foreground">
          {t("A Meta envia os contatos e as conversas aos poucos, nas próximas horas. Deixe o aplicativo aberto no celular enquanto isso.")}
        </p>
      ) : estado.prazoVencido ? (
        <p className="text-sm text-muted-foreground">
          {t("Passaram as 24 horas da Meta. Para trazer a agenda e as conversas, desconecte o número pelo aplicativo do celular e conecte de novo.")}
        </p>
      ) : (
        <div>
          <Button type="button" size="sm" variant="outline" onClick={() => pedir.mutate()} disabled={pedir.isPending}>
            {pedir.isPending ? t("Pedindo…") : t("Pedir de novo")}
          </Button>
        </div>
      )}
    </Card>
  );
}

export function CanalOficialClient({
  comBotaoDeConectar = true,
}: {
  /**
   * Em Conexões, conectar é só pelo botão único "Conectar WhatsApp" do topo, que
   * abre a mesma janela do Facebook. O onboarding não tem esse botão e mantém o
   * cartão daqui.
   */
  comBotaoDeConectar?: boolean;
} = {}) {
  const t = useT();
  const { data, isPending } = useOfficialChannel();
  const conectar = useConnectOfficialChannel();
  const registrarWebhook = useRegistrarWebhookOficial();
  const [form, setForm] = useState({ phone_number_id: "", waba_id: "", token: "" });

  const estado = data?.data;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const r = await conectar.mutateAsync(form);
    toast.success(`${t("Conectado:")} ${r.data.displayName} ${r.data.phoneNumber ?? ""}`.trim());
    // O token some do formulário assim que grava — deixá-lo na tela seria mantê-lo
    // em memória do navegador sem motivo, e ele não volta em nenhum GET.
    setForm((f) => ({ ...f, token: "" }));
  }

  if (isPending) return <p className="text-sm text-muted-foreground">{t("Carregando…")}</p>;

  return (
    <div className="flex flex-col gap-4" data-testid="canal-oficial-root">
      {estado?.connected ? (
        <Card className="p-4" data-testid="canal-conectado">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{estado.displayName}</span>
            {estado.phoneNumber ? (
              <Badge variant="outline" className="font-mono text-xs">
                {estado.phoneNumber}
              </Badge>
            ) : null}
            <Badge>{estado.status ?? "—"}</Badge>
            {/* Mostra que o token EXISTE, nunca qual é. */}
            <Badge variant={estado.hasToken ? "outline" : "destructive"}>
              {estado.hasToken ? t("credencial guardada") : t("sem credencial")}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            WABA <span className="font-mono">{estado.wabaId}</span> · {t("número")}{" "}
            <span className="font-mono">{estado.phoneNumberId}</span>
          </p>
        </Card>
      ) : null}
      {estado?.numeros && estado.numeros.length > 1 ? (
        <Card className="flex flex-col gap-2 p-4" data-testid="canal-oficial-outros-numeros">
          <p className="text-sm">
            {t("Esta empresa tem mais de um número oficial. Os detalhes acima são do que está funcionando; todos aparecem em Conexões › Números, cada um com os próprios botões.")}
          </p>
          <ul className="flex flex-col gap-1 text-sm">
            {estado.numeros.map((n) => (
              <li key={n.channel_session_id} className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">{n.phoneNumber ?? "—"}</span>
                <span className="text-muted-foreground">{n.displayName ?? ""}</span>
                <Badge variant={n.status === "WORKING" ? "outline" : "destructive"}>{n.status ?? "—"}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {estado?.connected ? <CelularDoNumero estado={estado.celular ?? null} /> : null}
      {estado?.channel_session_id && <ChannelAiAccess channelId={estado.channel_session_id} />}

      {estado?.webhook ? (
        <Card className="flex flex-col gap-3 p-4">
          <div>
            <h2 className="font-medium">
              {estado.webhookRegistro?.registrado
                ? t("Webhook registrado pela instalação")
                : t("Cole isto no painel da Meta")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {estado.webhookRegistro?.registrado ? (
                t(
                  "O CRM apontou o webhook deste número para cá — não é preciso colar nada no painel da Meta. Os valores abaixo ficam para conferência.",
                )
              ) : (
                <>
                  {t("Em")} <strong>WhatsApp → {t("Configuração")}</strong>
                  {t(", na seção de Webhook. Sem esse passo o canal envia, mas")}{" "}
                  <strong>{t("não recebe")}</strong>
                  {t(" — as respostas do cliente não chegam e a janela de 24 horas nunca abre.")}
                </>
              )}
            </p>
          </div>

          {/*
            O aviso só aparece quando o CRM TENTOU registrar e não conseguiu. Nulo
            (banco sem a migration 0311) cai no passo manual acima, que continua
            verdadeiro — a tela nunca diz "registrado" sem ter registrado.
          */}
          {estado.webhookRegistro && !estado.webhookRegistro.registrado ? (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-3">
              <Badge
                variant="outline"
                className="border-amber-500/60 font-normal text-amber-700 dark:text-amber-400"
              >
                {t("Webhook pendente")}
              </Badge>
              <span className="text-sm">
                {estado.webhookRegistro.erro ?? t("o registro ainda não foi feito")}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => registrarWebhook.mutate()}
                disabled={registrarWebhook.isPending}
              >
                {registrarWebhook.isPending ? t("Tentando…") : t("Tentar de novo")}
              </Button>
            </div>
          ) : null}

          <ParaColar rotulo={t("URL de callback")} valor={estado.webhook.callbackUrl} />
          {estado.webhook.appCallbackUrl ? (
            <div className="flex flex-col gap-1">
              <ParaColar rotulo={t("URL do app (uma só para a instalação)")} valor={estado.webhook.appCallbackUrl} />
              <span className="text-xs text-muted-foreground">
                {t("Quem administra a instalação registra esta URL na Meta com um clique, em Admin › API Oficial (Meta). É por ela que chegam o estado dos modelos e as mensagens enviadas pelo aplicativo do celular.")}
              </span>
            </div>
          ) : null}
          <ParaColar
            rotulo={t("Token de verificação")}
            valor={estado.webhook.verifyToken}
            semValor={
              // Desde a 0257 o token vive na tela de administração da instalação
              // e é mostrado UMA vez, quando é gerado. Mandar "definir no
              // servidor" quem já cadastrou tudo por lá seria mandá-lo editar um
              // arquivo que ele não precisa abrir — e o valor do arquivo nem é
              // mais o que a Meta precisa receber.
              <span className="flex flex-col items-start gap-1">
                {estado.webhook.verifyTokenOrigem === "instalacao" ? (
                  <span className="text-sm text-muted-foreground" data-testid="token-na-instalacao">
                    {t("Já cadastrado na administração da instalação. Ele aparece uma vez só, quando é gerado — se não foi guardado, quem administra a instalação gera outro em Admin › API Oficial (Meta).")}
                  </span>
                ) : (
                  <span className="text-sm text-destructive" data-testid="token-nao-configurado">
                    {t("Ainda não configurado. Quem administra a instalação cadastra em Admin › API Oficial (Meta), e o token aparece lá pronto para copiar.")}
                  </span>
                )}
                {estado.webhook.configurarEm ? (
                  <Link
                    href={estado.webhook.configurarEm}
                    data-testid="abrir-app-da-meta"
                    className="text-sm font-medium underline underline-offset-2"
                  >
                    {t("Abrir API Oficial (Meta) na administração")}
                  </Link>
                ) : null}
              </span>
            }
          />
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("Campos a assinar")}
            </span>
            <div className="flex flex-wrap gap-1">
              {estado.webhook.fields.map((f) => (
                <Badge key={f} variant="outline" className="font-mono text-xs">
                  {f}
                </Badge>
              ))}
            </div>
          </div>
        </Card>
      ) : null}

      {estado?.connected ? (
        <ParaIntegrar
          campos={[
            { rotulo: t("Endpoint da API"), valor: estado.endpoint ?? null },
            { rotulo: t("ID do número de telefone"), valor: estado.phoneNumberId ?? null },
            { rotulo: t("ID da conta do WhatsApp Business"), valor: estado.wabaId ?? null },
          ]}
          ajuda={
            <div className="space-y-1.5">
              <p>
                {t(
                  "O token de acesso é criado no painel da Meta: Configurações do Business → Usuários do sistema → gerar token permanente.",
                )}
              </p>
              <p>
                {t(
                  "O webhook de um número aponta para um só destino. Para os dois CRMs receberem ao mesmo tempo, um deles precisa reencaminhar as mensagens ao outro.",
                )}
              </p>
            </div>
          }
          aviso={
            <>
              {t("Um número tem um único webhook.")}{" "}
              {t("Para operar em dois CRMs ao mesmo tempo, configure o reencaminhamento de mensagens.")}
            </>
          }
        />
      ) : null}

      {estado?.login && !comBotaoDeConectar ? (
        <p className="text-sm text-muted-foreground" data-testid="conectar-pelo-botao-unico">
          {estado.connected
            ? t("Para trocar o número, use o botão Conectar WhatsApp no topo da tela e escolha API oficial.")
            : t("Para conectar, use o botão Conectar WhatsApp no topo da tela e escolha API oficial.")}
        </p>
      ) : null}

      {estado?.login && comBotaoDeConectar ? (
        <Card className="flex flex-col gap-3 p-4">
          <div>
            <h2 className="font-medium">
              {estado.connected ? t("Trocar o número conectado") : t("Conectar canal oficial")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("A janela do Facebook abre, você escolhe a conta do WhatsApp Business e o número, e o canal fica pronto para enviar e receber. Nada para copiar ou colar.")}
            </p>
          </div>
          <ConectarComFacebook login={estado.login} conectado={estado.connected} />
        </Card>
      ) : null}

      <FormularioColado recolhido={Boolean(estado?.login)} conectado={Boolean(estado?.connected)}>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Os três valores vêm do seu app na Meta (")}
          <strong>WhatsApp → {t("Configuração da API")}</strong>
          {t("). A credencial é")} <strong>{t("validada com a Meta antes de ser gravada")}</strong>
          {t(" — se o número não responder, nada é salvo.")}
        </p>

        <form onSubmit={enviar} className="mt-4 flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pnid">{t("ID do número de telefone")}</Label>
            <Input
              id="pnid"
              value={form.phone_number_id}
              onChange={(e) => setForm((f) => ({ ...f, phone_number_id: e.target.value }))}
              placeholder="1103328999528818"
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="waba">{t("ID da conta do WhatsApp Business")}</Label>
            <Input
              id="waba"
              value={form.waba_id}
              onChange={(e) => setForm((f) => ({ ...f, waba_id: e.target.value }))}
              placeholder="2434045433735175"
              required
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tok">{t("Token de acesso")}</Label>
            <CampoDeChave
              id="tok"
              value={form.token}
              onChange={(e) => setForm((f) => ({ ...f, token: e.target.value }))}
              placeholder={
                estado?.hasToken ? t("•••• (já guardado — preencha para trocar)") : "EAAG…"
              }
              required
            />
            <span className="text-xs text-muted-foreground">
              {t("Guardado cifrado. Não é exibido de volta em nenhum momento.")}
            </span>
          </div>
          <Button type="submit" disabled={conectar.isPending} data-testid="btn-conectar">
            {conectar.isPending ? t("Validando com a Meta…") : t("Validar e conectar")}
          </Button>
        </form>
      </FormularioColado>
    </div>
  );
}
