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
  ligado, decisão do Gabriel em 19/10) e **não** roda `preDeployCommand`. Por isso, PR com migration que só acrescenta
  **só mescla depois de a migration estar aplicada em produção** — `drizzle-kit migrate` de dentro de `packages/api`
  com a URL do pooler (porta 5432, `?uselibpqcompat=true&sslmode=require`), feito pelo Gabriel ou com o ok dele — e
  do `GET /version` mostrar o número novo. A API velha convive com a coluna nova; a API nova sem a coluna quebra (em
  16/10 a #272 entrou antes da 0074 e a leitura de cliente quebrou em produção). Migration que apaga, renomeia ou
  muda tipo continua esperando o Gabriel decidir o caminho. Nunca por `bun x nx run api:migrate:dev` (o `.env` da
  raiz é o remoto).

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

Quando um usecase chama um dos métodos de transição dupla (`faceConfirmada()`, `preAprovacaoAprovada()`, `preAprovacaoPendente()`), a entidade faz duas transições atômicas em uma chamada e persiste apenas o estado final. O usecase salva uma vez, após a chamada inteira. A responsabilidade de mostrar a tela de celebração (04G identidade confirmada, 05H pre-aprovacao aprovada, 05I pre-aprovacao pendente) é da aplicação cliente — ela reage ao seu próprio sucesso localmente, sem esperar `GET /jornada`. A jornada responde "onde o cliente parou", não "qual tela pisca agora".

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
(`bun fidelity:pen node <id> --depth 3`), exportar o alvo (`bun fidelity:pen export <id>`, com o
app Pen aberto no `.pen`), escrever a story com dado fixo e `parameters.fidelity = { pen }`, e medir
com `bun fidelity --pen <id>`. A entrega de uma task de telas fecha com `bun fidelity --group <g>`
saindo com código 0 — os grupos estão em `fidelity.config.json`. Divergência se resolve com token,
nunca com valor arbitrário do Tailwind (`p-[18px]`); valor fora da escala no pen é achado contra o pen.
