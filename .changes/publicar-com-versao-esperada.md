---
impacto: nada_mudou
secao: corrigido
titulo: Publicar uma versão do agente não apaga mais outra publicada no meio
---
Quem publica uma versão do agente (pela tela, pela API, ao voltar uma versão, ao aplicar ou desfazer uma lição, ou na promoção do teste A/B) passa a informar qual versão viu no ar. Se outra entrou nesse meio tempo, a publicação é recusada com o aviso "Outra versão foi publicada enquanto você editava", em vez de apagar a regra nova sem ninguém perceber. A API aceita `expected_published_version_id` (opcional) no corpo de `POST /api/v1/ai/agents/:id/publish`.
