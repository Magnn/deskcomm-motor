/**
 * QUE CAMINHO DE INSTALAÇÃO o aparelho tem (o funil do app no celular, 0994). Cada um instala de um jeito:
 *  - android/computador: o navegador oferece instalar (`beforeinstallprompt`); sem a oferta, pelo menu do navegador;
 *  - iphone: só pelo Compartilhar › Adicionar à Tela de Início — e só lá o aviso diário funciona (iOS 16.4+);
 *  - outro_app: o navegador embutido do Instagram, Facebook, TikTok ou do app do Google não instala nada: o passo é
 *    abrir no navegador de verdade.
 * Pura: recebe o user agent, para o teste não depender de um navegador.
 */
export const APARELHOS = ["android", "iphone", "outro_app", "computador"] as const;
export type Aparelho = (typeof APARELHOS)[number];

const DENTRO_DE_OUTRO_APP = /FBAN|FBAV|FB_IAB|Instagram|Line\/|musical_ly|BytedanceWebview|TikTok|GSA\//;

export function aparelhoDoNavegador(ua: string): Aparelho {
  if (DENTRO_DE_OUTRO_APP.test(ua)) return "outro_app";
  if (/iphone|ipad|ipod/i.test(ua)) return "iphone";
  if (/android/i.test(ua)) return "android";
  return "computador";
}
