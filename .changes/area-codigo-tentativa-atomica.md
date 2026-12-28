---
impacto: nada_mudou
secao: corrigido
titulo: O código de entrada da área não aceita mais palpites do que o teto
---

Na área do cliente, o código de 6 dígitos enviado por e-mail aceitava, com pedidos simultâneos, mais tentativas do que as 5 previstas: o contador era lido, comparado e só depois somado. Agora a tentativa é gasta antes da comparação, e pedidos ao mesmo tempo disputam a mesma tentativa. Também entrou uma verificação automática que reprova rota nova da área que não diga quem tem direito a ela.
