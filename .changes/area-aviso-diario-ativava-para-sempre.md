---
impacto: nada_mudou
secao: corrigido
titulo: Área do cliente — "Ativar aviso" ficava em "Ativando…" para sempre
---

O botão do aviso diário esperava o service worker controlar a página aberta, o que nunca acontecia quando a
área abre em `/c/<slug>` ou pelo apelido. Agora espera a ativação do próprio registro, e a inscrição é gravada.
