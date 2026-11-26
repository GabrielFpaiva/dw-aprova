# Envio à Google Play

`bun run play:enviar <app|hub> [internal|alpha|beta]` sobe o AAB já gerado para uma faixa de teste, pela API de
publicação. Faixa padrão: `internal` (teste interno). Produção fica de fora: promover uma versão é no Play Console.

O script só roda na `main` e não gera o AAB: antes, rode o build do README de cada app (`packages/app`, `packages/hub`) com o
`versionCode` maior que o último enviado.

## A conta de serviço (uma vez)

O script entra como uma conta de serviço do Google. O JSON dela fica fora do repo, em
`~/.android-keys/play-service-account.json` (ou no caminho de `PLAY_SERVICE_ACCOUNT`).

1. **Google Cloud** (projeto `dwaprova`, o mesmo do Firebase): APIs e serviços → ativar **Google Play Android
   Developer API**.
2. IAM e administrador → Contas de serviço → **Criar conta de serviço** (`play-envio`), sem papel no projeto. Na conta
   criada: Chaves → Adicionar chave → JSON. Salve como `~/.android-keys/play-service-account.json`.
3. **Play Console** → Usuários e permissões → **Convidar novos usuários** → o e-mail da conta de serviço
   (`play-envio@dwaprova.iam.gserviceaccount.com`). Em Permissões do app, adicione DW Aprova e DW Hub com **Lançar
   apps para faixas de teste** (e o que essa opção marcar junto). Nada de permissão de conta inteira.

O primeiro AAB de um app novo sobe pelo Play Console: a API só aceita versões depois que o app já tem uma.
