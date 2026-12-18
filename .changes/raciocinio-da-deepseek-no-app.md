---
impacto: nada_mudou
secao: corrigido
titulo: DEEPSEEK_THINKING passa a valer também nas chamadas de IA do app (área do cliente, prospecção, automações)
---

A variável era descartada pela validação de ambiente do app, então o raciocínio da DeepSeek ficava ligado ali mesmo com
`DEEPSEEK_THINKING=disabled`: respostas curtas (a manhã, leituras da área) gastavam o teto inteiro pensando e voltavam
vazias. Quem já tinha a variável no `.env` passa a ter o efeito esperado; sem ela, nada muda.
