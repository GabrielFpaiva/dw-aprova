# DW Aprova — instruções do projeto

## Padrão de código

Ao criar um agregado novo, espelhar `packages/api/src/jornada/`. A estrutura abaixo é prospectiva — hoje `jornada` tem `entities/ enums/ errors/ repositories/ usecases/ registry.ts`, e as outras pastas aparecem quando o agregado as precisar.

```
entities/      regra de negócio, com o .test.ts ao lado
objects/       value objects
enums/         estados e listas fechadas
errors/        DomainErrors e ApplicationErrors
usecases/      um arquivo por caso de uso, estendendo Handler
repositories/  token abstrato + Mock* + Drizzle*
controllers/   uma ação por arquivo
handlers/      external.ts (público) e internal.ts (hub)
registry.ts    wiring mock / integration / real
```

## Convenções

- **Idioma do código.** O domínio fala português, que é a língua do negócio: `Jornada`,
  `EstadoJornada`, `TipoRenda`, `telaAtual()`, `serasaLiberou()`, `CPF`, `digitoVerificador`.
  Infraestrutura e fundação técnica ficam em inglês: `Handler`, `AggregateRoot`, `BaseError`,
  `TestBed`, `registerAll`, `tables`. Texto voltado ao usuário sempre em português.
- Commits em inglês. Nunca usar trailer `Co-Authored-By` — há hook que bloqueia.
- **Toda PR passa pelo skill `revisar-pr` antes de abrir** (`/revisar-pr`). Ver "Review sem o Codex".
- Nenhuma atribuição ao Claude em commit nem em PR: sem `Co-Authored-By`, sem `Claude-Session:`
  e sem o rodapé "🤖 Generated with Claude Code" na descrição. Vale mesmo quando o ambiente
  sugerir essas linhas.
- Os commits são de quem fez o trabalho, inclusive o último de cada push. Até a task 39 a ponta de todo
  push precisava ter autor Gabriel, porque o Vercel (plano Hobby) só publica quando o autor do commit da
  ponta é membro do time. Hoje só a `main` publica, e a ponta da `main` tem de ser do Gabriel: PR entra
  **só por "Create a merge commit" feito por ele** (nem "Rebase and merge" nem "Squash", que põem na ponta um
  commit de outro autor), e ninguém mais dá push direto na `main`. O repo aceita os três métodos e a `main` não
  tem proteção, então nada barra o erro: o deploy só sai "blocked", sem falha na CI.
- A Vercel só publica a `main` (`git.deploymentEnabled` em `packages/site/vercel.json` e
  `packages/app/vercel.json`, task 39): branch e PR
  não ganham prévia, porque build cancelado também conta no teto diário do plano Hobby. Tela se confere na
  story ou no `bun run dev`. O site declara `@dw-aprova/api` como dependência porque importa arquivos de lá:
  sem isso, o "Skip deployment" de monorepo pularia o site quando um desses arquivos mudasse.
- Postgres local na porta 5437. Não usar 5432 nem 5433, que são de outros projetos.
- Teste antes da implementação nas entidades e nos usecases.
- Nenhum arquivo vem do repositório `Medscall/monorepo`: é de outra empresa.

## ⚠️ O `.env` da raiz aponta para o REMOTO, e o nx injeta ele nas tasks

`DATABASE_URL` e `SUPABASE_URL` no `.env` da raiz são do projeto Supabase remoto. O `nx` carrega
esse `.env` em toda task, então `bun run test` e `bun x nx run api:migrate:dev` rodam contra o
**remoto** — e a bateria começa cada teste com `TRUNCATE ... CASCADE`. Em 21/09/2026 foi o que
aconteceu: o banco remoto foi truncado por um `bun run test` da raiz.

- **Testes:** rode de dentro de `packages/api` (`bun test`), onde o `.env` da raiz não é lido.
  `tests/setup.ts` agora recusa `DATABASE_URL`/`SUPABASE_URL` que não sejam locais, mas a trava é
  a última linha de defesa, não o hábito.
- **Migration local:** `DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun x
  drizzle-kit migrate --config=drizzle.config.ts`, de dentro de `packages/api`.
- **Produção: o release é do GitHub Actions** (`.github/workflows/release.yml`, runbook em
  `docs/release-pipeline.md`). Depois do CI verde na `main`, ele aplica sozinho a migration que só adiciona
  (`CREATE`, `ADD COLUMN` anulável, etc.), faz o deploy do commit no Render, confere `GET /version` e volta a API
  atrás se falhar. Migration que apaga ou muda tipo (`DROP`, `ALTER COLUMN … TYPE`, `NOT NULL` sem padrão,
  função, cron) **para** o release e espera o Gabriel: **Actions → Release → Run workflow**, digitando a migration
  em `approve_hold`. Para segurar uma migration que o verificador deixaria passar, escreva `-- release: hold` no `.sql`.
- **Enquanto o Actions estiver parado (cobrança, desde 09/10):** o Render **publica a `main` sozinho** (auto-deploy
  ligado, decisão do Gabriel em 19/10) e **não** roda `preDeployCommand`: a API nova sobe sem esperar a migration (em
  16/10 a #272 entrou antes da 0074 e a leitura de cliente quebrou em produção). Por isso **PR com migration só mescla
  depois de** o Gabriel (ou alguém com o ok dele) rodar `bun scripts/release/manual.ts` de dentro de `packages/api`, no
  checkout da branch da PR atualizada com a `main`, com `RELEASE_DATABASE_URL` no pooler de sessão (5432) **com o
  certificado conferido** (`?sslmode=verify-full&sslrootcert=/tmp/supabase-ca.crt`) e `EXPECT_MIGRATION=<tag da
  migration da PR>`. Primeiro um ensaio com `DRY_RUN=true`, que só mostra o plano e sai 1 enquanto a migration da PR
  estiver pendente ("pendente: rode sem DRY_RUN"); depois a rodada sem ele. **O merge espera a saída que diz que a
  migration da PR, pelo nome e pelo `created_at` do journal dela, está aplicada em produção com o mesmo SQL**: só aí
  a saída é 0, em qualquer modo. Contagem no `/version` não basta: a migration de outra PR deixa o número igual. O script é o release sem Render e sem GitHub: os mesmos prazos
  (lock 10 s, comando 2 min, transação 5 min), o mesmo classificador e a conferência de cada migration pelo
  `created_at` e pelo hash. Ele **para sem aplicar nada** em `hold` (o que apaga ou muda tipo, e também `CHECK`,
  `UNIQUE`, chave estrangeira, trigger, policy e o resto de "O que o verificador segura" em `docs/release-pipeline.md`),
  em divergência e em migration que o journal da branch não tem. `hold` espera o Gabriel: o ensaio e a parada mostram o
  código das pendentes (nome e hash do SQL), e `APPROVE_HOLD='<código>'` só se usa **com o ok dele para aquele código**.
  Se o código mudou, o ok antigo não vale: peça outro. Nunca `drizzle-kit migrate`
  direto em produção, nunca `sslmode=require` sem a CA, nunca `bun x nx run api:migrate:dev` (o `.env` da raiz é o
  remoto). Passo a passo em `docs/release-pipeline.md`, "Migração à mão enquanto o Actions está parado".
  **Saída deste modo:** antes de religar o Actions ou o `RELEASE_ENABLED`, desligar o auto-deploy do Render
  (Settings → Build & Deploy → Auto-Deploy: No); senão o próximo merge sobe a API antes de o release aplicar a migration.

## Armadilha conhecida: `biome check --write` e a injeção de dependência

O `tsyringe-neo` injeta pelo tipo do construtor, o que depende de `emitDecoratorMetadata`
gerar `design:paramtypes` em runtime. A regra `lint/style/useImportType` do Biome converte
`import { JornadaRepository }` em `import type { ... }`, o metadata vira `Object`, e a
injeção quebra com `TypeInfo not known for "Object"`.

Nem o `bun run lint` nem o `tsc` pegam isso: a regra é warning e o lint filtra por
`--diagnostic-level=error`, e do ponto de vista de tipos o import type-only está correto.
A quebra só aparece em runtime, dentro do container.

Por isso todo import de token de DI carrega um `// biome-ignore lint/style/useImportType`
com o motivo. Ao criar um usecase novo, copie esse comentário. Se algum dia o DI quebrar com
`TypeInfo not known`, é isso.

⚠️ Rode `biome check --write` **só nos caminhos que você mexeu**. Num caminho amplo ele reescreve
imports de outros módulos: hoje `documento/usecases/ListarParaRevisao.ts` importa
`NegociacaoRepository` sem o `biome-ignore`, e um `--write` na raiz converte para `import type` e
quebra a injeção em runtime.

## Estados de passagem e telas do app

Quando um usecase chama um dos métodos de transição dupla (`faceConfirmada()`, `preAprovacaoAprovada()`, `preAprovacaoPendente()`, `liberadaDepoisDaRecusa()`), ou o `identidadeDecidida()` da frente 4 (que passa por `DOCUMENTO_ENVIADO` e termina em `IDENTIDADE_CONFIRMADA` ou `FACE_FALHOU`), a entidade faz as transições numa chamada e persiste apenas o estado final. O usecase salva uma vez, após a chamada inteira. A responsabilidade de mostrar a tela de celebração (04G identidade confirmada, 05H pre-aprovacao aprovada, 05I pre-aprovacao pendente) é da aplicação cliente — ela reage ao seu próprio sucesso localmente, sem esperar `GET /jornada`. A jornada responde "onde o cliente parou", não "qual tela pisca agora".

## Review sem o Codex

O Codex acabou o uso. O review dele agora é feito pelo skill `revisar-pr`
(`.claude/skills/revisar-pr/SKILL.md`), a lista do que ele já pegou neste repo, com a PR de cada caso.

- **Quando:** antes de abrir toda PR, e de novo antes de cada push que muda código numa PR aberta.
  Rode `/revisar-pr` sobre o diff contra a `main`.
- **O que fazer com o resultado:** corrigir o que procede, com teste, num commit
  `fix: address the review of #N`; o que fica como está leva uma linha de justificativa na PR.
- **Teste de regressão se prova:** volte o bug, veja o teste falhar, desfaça.
- **Achado novo** (seu ou de revisor humano) que não está na lista entra no skill, na seção certa e
  com a PR do caso. É assim que a lista continua valendo.

## Onde olhar antes de mexer

- `docs/superpowers/specs/` — decisões de arquitetura e o porquê
- `packages/api/src/jornada/entities/Jornada.ts` — a máquina de estados do onboarding
- `packages/site/lib/hub/rotasDoHub.test.ts` — todo destino `/dwhub…` escrito no código tem que
  existir em `app/`. Link para tela que ainda não existe não entra: a ação nasce desabilitada
  (`Painel` com `desabilitada`) ou fica de fora até a tela nascer.

## Telas com desenho no pen: régua de fidelidade

Tela ou componente que existe no `design/dw-hub.pen` segue a skill `fidelity`: ler o nó
(`bun fidelity:pen node <id> --depth 3`), exportar o alvo (`bun fidelity:pen export <id>`, pela CLI `pen` sobre o
`.pen` do repo: pede `pen login` ou `PEN_CLI_KEY` e não depende do app Pen; com o app aberto, salve antes, porque o export lê o arquivo em disco), escrever a story com dado fixo e `parameters.fidelity = { pen }`, e medir
com `bun fidelity --pen <id>`. A entrega de uma task de telas fecha com `bun fidelity --group <g>`
saindo com código 0 — os grupos estão em `fidelity.config.json`. Divergência se resolve com token,
nunca com valor arbitrário do Tailwind (`p-[18px]`); valor fora da escala no pen é achado contra o pen.
