/**
 * OS ÍCONES DA ÁREA DO CLIENTE: uma família só (Phosphor), num peso só.
 *
 * A área misturava três desenhos (traço fino do lucide, emoji do celular e ilustração de linha) e isso
 * lia como "montado", não "desenhado". Os nomes abaixo são os que as telas já usavam, para a troca não
 * mexer em cada tela: quem desenha a área importa daqui, nunca de `lucide-react` nem de emoji.
 *
 * Vem de `dist/ssr` porque a área é quase toda componente de servidor; o desenho é o mesmo no navegador.
 */
import type { ComponentType, CSSProperties, ReactNode, SVGProps } from "react";
import type { Icon, IconProps, IconWeight } from "@phosphor-icons/react";
import {
  ArrowCounterClockwise,
  Binoculars,
  Bird,
  ChatText,
  CloudRain,
  Compass,
  Eye,
  Fire,
  Ghost,
  HeartBreak,
  Lightning,
  LockOpen,
  Phone,
  Plant,
  Prohibit,
  Spiral,
  ArrowLeft as PArrowLeft,
  ArrowRight as PArrowRight,
  ArrowUp as PArrowUp,
  Bell as PBell,
  BellSlash,
  BookOpen as PBookOpen,
  Cake as PCake,
  CalendarHeart as PCalendarHeart,
  Camera as PCamera,
  CardsThree,
  CaretDown,
  CaretRight,
  CaretUp,
  ChatCircle,
  ChatsCircle,
  Check as PCheck,
  CheckCircle,
  Checks,
  Circle as PCircle,
  CircleNotch,
  Copy as PCopy,
  CreditCard as PCreditCard,
  DownloadSimple,
  Envelope,
  Export,
  FileText as PFileText,
  FilmStrip,
  Flame as PFlame,
  Gift as PGift,
  HandHeart as PHandHeart,
  Headphones as PHeadphones,
  Heart as PHeart,
  Key,
  Lock as PLock,
  LockKey,
  Microphone,
  Minus as PMinus,
  Moon as PMoon,
  MoonStars,
  PaperPlaneRight,
  Pause as PPause,
  PencilLine,
  Play as PPlay,
  QrCode as PQrCode,
  Receipt as PReceipt,
  ShareNetwork,
  Sparkle,
  StarFour,
  SpeakerHigh,
  Square as PSquare,
  Star as PStar,
  Sun as PSun,
  SunHorizon,
  Translate,
  Trash,
  TrendDown,
  TrendUp,
  User,
  Users,
  Wallet,
  Warning,
  X as PX,
} from "@phosphor-icons/react/dist/ssr";

/** O peso da casa. Trocar aqui troca a área inteira. */
const PESO: IconWeight = "regular";

/** As props que as telas passam. `strokeWidth` vinha do lucide e é ignorado: o peso é da casa. */
export interface PropsDoIcone extends Omit<IconProps, "weight"> {
  strokeWidth?: number | string;
  weight?: IconWeight;
  className?: string;
  style?: CSSProperties;
}

export type IconeDaArea = ComponentType<PropsDoIcone>;
/** Nome antigo do tipo, para as telas que tipavam mapas de ícone. */
export type LucideIcon = IconeDaArea;

function daCasa(I: Icon, nome: string): IconeDaArea {
  const C = ({ strokeWidth: _ignorado, weight, ...props }: PropsDoIcone) => <I weight={weight ?? PESO} {...props} />;
  C.displayName = nome;
  return C;
}

export const ArrowLeft = daCasa(PArrowLeft, "ArrowLeft");
export const ArrowRight = daCasa(PArrowRight, "ArrowRight");
export const ArrowUp = daCasa(PArrowUp, "ArrowUp");
export const Bell = daCasa(PBell, "Bell");
export const BellOff = daCasa(BellSlash, "BellOff");
export const BookOpen = daCasa(PBookOpen, "BookOpen");
export const Cake = daCasa(PCake, "Cake");
export const CalendarHeart = daCasa(PCalendarHeart, "CalendarHeart");
export const Camera = daCasa(PCamera, "Camera");
export const Check = daCasa(PCheck, "Check");
export const CheckCheck = daCasa(Checks, "CheckCheck");
export const CheckCircle2 = daCasa(CheckCircle, "CheckCircle2");
export const ChevronDown = daCasa(CaretDown, "ChevronDown");
export const ChevronRight = daCasa(CaretRight, "ChevronRight");
export const ChevronUp = daCasa(CaretUp, "ChevronUp");
export const Circle = daCasa(PCircle, "Circle");
export const Copy = daCasa(PCopy, "Copy");
export const CreditCard = daCasa(PCreditCard, "CreditCard");
export const Download = daCasa(DownloadSimple, "Download");
export const FileText = daCasa(PFileText, "FileText");
export const Film = daCasa(FilmStrip, "Film");
export const Flame = daCasa(PFlame, "Flame");
export const Gift = daCasa(PGift, "Gift");
export const HandHeart = daCasa(PHandHeart, "HandHeart");
export const Headphones = daCasa(PHeadphones, "Headphones");
export const Heart = daCasa(PHeart, "Heart");
export const KeyRound = daCasa(Key, "KeyRound");
export const Languages = daCasa(Translate, "Languages");
export const Loader2 = daCasa(CircleNotch, "Loader2");
export const Lock = daCasa(PLock, "Lock");
export const LockKeyhole = daCasa(LockKey, "LockKeyhole");
export const Mail = daCasa(Envelope, "Mail");
export const MessageCircle = daCasa(ChatCircle, "MessageCircle");
export const MessagesSquare = daCasa(ChatsCircle, "MessagesSquare");
export const Mic = daCasa(Microphone, "Mic");
export const Minus = daCasa(PMinus, "Minus");
export const Moon = daCasa(PMoon, "Moon");
export const MoonStar = daCasa(MoonStars, "MoonStar");
export const Pause = daCasa(PPause, "Pause");
export const PenLine = daCasa(PencilLine, "PenLine");
export const Play = daCasa(PPlay, "Play");
export const QrCode = daCasa(PQrCode, "QrCode");
export const Receipt = daCasa(PReceipt, "Receipt");
export const RotateCcw = daCasa(ArrowCounterClockwise, "RotateCcw");
export const Send = daCasa(PaperPlaneRight, "Send");
export const Share = daCasa(Export, "Share");
export const Share2 = daCasa(ShareNetwork, "Share2");
// A estrela de quatro pontas do verso das cartas, não o brilho múltiplo que virou ícone de IA.
export const Sparkles = daCasa(StarFour, "Sparkles");
export const Cartas = daCasa(CardsThree, "Cartas");
export const Square = daCasa(PSquare, "Square");
export const Star = daCasa(PStar, "Star");
export const Sun = daCasa(PSun, "Sun");
export const Sunrise = daCasa(SunHorizon, "Sunrise");
export const Trash2 = daCasa(Trash, "Trash2");
export const TrendingDown = daCasa(TrendDown, "TrendingDown");
export const TrendingUp = daCasa(TrendUp, "TrendingUp");
export const TriangleAlert = daCasa(Warning, "TriangleAlert");
export const UserRound = daCasa(User, "UserRound");
export const UsersRound = daCasa(Users, "UsersRound");
export const Volume2 = daCasa(SpeakerHigh, "Volume2");
export const WalletCards = daCasa(Wallet, "WalletCards");
export const X = daCasa(PX, "X");

// Os sinais e os sentimentos de "Sinais dele" (antes, emoji do celular).
export const IconeMensagem = daCasa(ChatText, "IconeMensagem");
export const IconeRapido = daCasa(Lightning, "IconeRapido");
export const IconeLigou = daCasa(Phone, "IconeLigou");
export const IconeApareceu = daCasa(Sparkle, "IconeApareceu");
export const IconePerguntou = daCasa(Binoculars, "IconePerguntou");
export const IconeDesbloqueou = daCasa(LockOpen, "IconeDesbloqueou");
export const IconeVisualizou = daCasa(Eye, "IconeVisualizou");
export const IconeSumiu = daCasa(Ghost, "IconeSumiu");
export const IconeOutraPessoa = daCasa(HeartBreak, "IconeOutraPessoa");
export const IconeBloqueou = daCasa(Prohibit, "IconeBloqueou");
export const IconePaz = daCasa(Bird, "IconePaz");
export const IconeEsperanca = daCasa(Plant, "IconeEsperanca");
export const IconeAnsiedade = daCasa(Spiral, "IconeAnsiedade");
export const IconeTristeza = daCasa(CloudRain, "IconeTristeza");
export const IconeRaiva = daCasa(Fire, "IconeRaiva");
export const IconeSemEntender = daCasa(Compass, "IconeSemEntender");

/**
 * OS ÍCONES DESENHADOS PARA A CASA (marca de 20/12/2026): as cinco abas não usam pacote pronto. Cada um vem da
 * mesa da cigana (a lua nascendo no horizonte, sem estrela ao lado: lua com estrela é símbolo do Islã, as cartas abertas, o olho com a fechadura, a conversa com a estrela, a
 * pessoa com a lua), numa grade de 24, traço de 1,5 e pontas redondas. `strokeWidth` engrossa a aba aberta.
 */
function desenhado(nome: string, tracos: ReactNode): IconeDaArea {
  const C = ({ strokeWidth, weight: _peso, size, color, mirrored: _m, alt: _a, children: _c, ...props }: PropsDoIcone) => (
    <svg
      viewBox="0 0 24 24"
      width={size ?? "1em"}
      height={size ?? "1em"}
      fill="none"
      stroke={color ?? "currentColor"}
      strokeWidth={strokeWidth ? Math.min(Number(strokeWidth), 2) : 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...(props as SVGProps<SVGSVGElement>)}
    >
      {tracos}
    </svg>
  );
  C.displayName = nome;
  return C;
}

export const IconeHoje = desenhado(
  "IconeHoje",
  <>
    <path d="M3 18.5h18" />
    <path d="M16.2 14.5a6.2 6.2 0 1 1-6.9-8.8 5 5 0 0 0 6.9 8.8z" />
  </>,
);
export const IconeLeituras = desenhado(
  "IconeLeituras",
  <>
    <rect x="8.6" y="3.5" width="6.8" height="11" rx="1.2" />
    <path d="M7.2 6.1 4.4 7a1.2 1.2 0 0 0-.8 1.5l2.6 8.1a1.2 1.2 0 0 0 1.5.8l3-.9" />
    <path d="M16.8 6.1l2.8.9a1.2 1.2 0 0 1 .8 1.5l-2.6 8.1a1.2 1.2 0 0 1-1.5.8l-3-.9" />
    <path d="M5 20.5h14" />
  </>,
);
export const IconeGuias = desenhado(
  "IconeGuias",
  <>
    <path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
    <circle cx="12" cy="11.2" r="1.7" />
    <path d="M11.4 12.6h1.2l.5 2.2h-2.2z" />
  </>,
);
export const IconeConversa = desenhado(
  "IconeConversa",
  <>
    <path d="M20.5 11.5c0 4-3.8 7-8.5 7-1.2 0-2.3-.2-3.3-.5L4 19.5l1.3-3.6A6.6 6.6 0 0 1 3.5 11.5c0-4 3.8-7 8.5-7s8.5 3 8.5 7z" />
    <path d="M12 8.6l.7 1.6 1.6.7-1.6.7-.7 1.6-.7-1.6-1.6-.7 1.6-.7z" />
  </>,
);
export const IconeVoce = desenhado(
  "IconeVoce",
  <>
    <circle cx="12" cy="9" r="3.6" />
    <path d="M5 20.5c1.1-3.6 3.8-5.4 7-5.4s5.9 1.8 7 5.4" />
    <path d="M17.8 3.6a2.6 2.6 0 1 0 2.6 3.4 2 2 0 0 1-2.6-3.4z" />
  </>,
);
