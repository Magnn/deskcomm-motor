---
impacto: nada_mudou
secao: alterado
titulo: O deploy da VPS só anda para a frente
---
`ops/vps/deploy.sh` recusa um commit que não está na `main` ou que não contém a versão que está no ar (lida da imagem no `.env`, não do checkout). Duas pessoas fazendo deploy no mesmo dia não desfazem mais o trabalho uma da outra. `--voltar` continua voltando para a anterior, e `--forcar` libera um caso excepcional.
