/**
 * O que a guia diz na prática: a legenda da tela e o áudio de `public/area-voz/estrela/<id>.mp3` são a mesma fala.
 * Mudou o texto, grave o áudio de novo. `dN` entra depois da respiração N. Ela só narra o que aconteceu de verdade
 * na tela: nunca diz que a luz veio do ar dela, porque não há sensor.
 */
export const FALAS = {
  i1: "Chega mais, meu bem. Eu estou aqui com você.",
  i2: "Encosta as costas e solta os ombros.",
  p1: "Puxa o ar pelo nariz.",
  s1: "E solta, bem devagar.",
  d2: "Olha. O primeiro traço da sua estrela.",
  d4: "Se perder o ritmo, não faz mal. É só voltar na próxima.",
  d6: "Repara no ar saindo. Só isso.",
  d8: "Metade da estrela.",
  d10: "Solta o queixo também.",
  d12: "Faltam só dois traços.",
  d14: "Agora, o último.",
  f1: "Pronto. Ela fechou.",
  f2: "Deixa ela pousar na sua mão.",
  f3: "Pode fechar os olhos. Quando quiser, é só voltar.",
  d1: "O som sobe, você puxa. O som desce, você solta.",
  v1: "Que bom que você voltou.",
  lpaz: "Da última vez, você levou a palavra paz.",
  lcoragem: "Da última vez, você levou a palavra coragem.",
  lclareza: "Da última vez, você levou a palavra clareza.",
  ldescanso: "Da última vez, você levou a palavra descanso.",
  f22: "Pronto. A sua mão está completa.",
} as const;
export type Fala = keyof typeof FALAS;
