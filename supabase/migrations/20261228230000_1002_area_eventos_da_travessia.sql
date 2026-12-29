-- 1002 — A TRAVESSIA: `area_eventos.tipo` ganha 'pratica_feita' (a cliente terminou uma prática guiada; `ref` = a palavra
-- que ela levou). É dessas linhas que sai a mão dela: um dia com prática, uma estrela. Por quê (28/12/2026): a memória
-- da prática precisa acompanhar a ficha, não o aparelho. A lista só AMPLIA: nenhuma linha existente passa a violar.
set local lock_timeout = '5s';
alter table public.area_eventos drop constraint if exists area_eventos_tipo_check;
alter table public.area_eventos add constraint area_eventos_tipo_check check (tipo in (
  'convite_criado', 'entrou', 'visitou', 'material_aberto', 'servico_visto', 'checkout_clicado', 'desejo', 'email_salvo', 'saiu', 'carta_do_dia', 'diario_escrito', 'aniversario_salvo', 'circulo_checkout', 'circulo_ativado', 'pergunta_enviada', 'presente_checkout', 'presente_pago', 'presente_usado', 'ano_pessoal_checkout', 'ano_pessoal_pago', 'etapa_feita', 'leitura_checkout', 'leitura_paga', 'leitura_revelada', 'creditos_checkout', 'creditos_pagos', 'aviso_ligado', 'aviso_desligado', 'perfil_salvo', 'simpatia_checkout', 'simpatia_paga', 'simpatia_feita', 'contribuicao_checkout', 'contribuicao_paga', 'sinastria_checkout', 'sinastria_paga', 'quiz_checkout', 'quiz_pago', 'mao_lida', 'mao_checkout', 'mao_paga', 'sonho_lido', 'sonho_checkout', 'sonho_pago', 'plano_checkout', 'plano_ativado', 'mapa_lido', 'mapa_checkout', 'mapa_pago', 'indicacao_clicada', 'sinal_registrado', 'memoria_esquecida', 'app_oferecido', 'app_instalar_tocado', 'app_instalado', 'pratica_feita'
));
