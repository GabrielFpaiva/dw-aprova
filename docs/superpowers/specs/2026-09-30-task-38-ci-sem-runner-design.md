# 38 · Infra · CI do GitHub sem runner — design

> Vem do `docs/BACKLOG.md` (linha 38: "as PRs de 29/09 foram validadas só localmente; a #138 pôs no
> `ci.yml` a suíte do celular, cerca de 3 min") e da nota do ClickUp ("Os jobs terminam em 2 s sem
> runner (`runner_id: 0`)").
>
> **Estado (12/10):** a parte de código do bloco 3 está no `ci.yml` (itens 1 a 4; o 5 não, ver
> abaixo). Diagnóstico e cobrança (blocos 1 e 2) continuam com o Gabriel — estão nas configurações de
> cobrança da conta dele, a que nenhum agente tem acesso.

## Como é hoje

### O workflow

`.github/workflows/ci.yml` roda em todo `pull_request` e em `push` na `main`, com dois jobs em
`ubuntu-latest`:

- `api-docker-build` (`:9-15`): `docker build` da API, o mesmo do Render.
- `verify` (`:17-83`): `supabase start` (~10 imagens do ghcr.io), `bun install`, Biome, `tsc`,
  migration, testes da API e do site, Playwright (`site:test-e2e` e `test:e2e:2fa`) e, desde a #138
  (`f953c758`), `test:e2e:celular` (`:79-83`), que refaz o build do Storybook antes
  (`packages/site/playwright.celular.config.ts:8-9`, `webServer`).

Não há `concurrency` (push novo numa PR não cancela a execução anterior) nem filtro de caminho (PR só
de docs roda tudo). Os outros dois workflows, `claude-review.yml` (PR aberta ou fora de rascunho) e
`claude.yml` (comentário `@claude`), também usam `ubuntu-latest`.

### O que a API do GitHub mostra (lido em 29/09 pelo conector do GitHub)

- Repositório `GabrielFpaiva/dw-aprova`: **privado**, dono é **conta de usuário** (não organização).
- **Última execução com runner:** run #285 (`36485558333`, merge da #95), 28/09 21:21–21:27 UTC,
  sucesso. Jobs com `runner_id` preenchido; `verify` levou **5 min 46 s** (supabase start 1 min 47 s,
  testes 53 s, e2e 1 min 22 s + 16 s) e `api-docker-build`, **58 s**. Essa execução ainda não tinha a
  suíte do celular.
- **Primeira sem runner:** run #286 (`36486245563`), 28/09 21:27:44 UTC, seis minutos depois.
  Desde então **todas** (até a #420, merge da #146) terminam em 2 a 4 s como `failure`, com os dois
  jobs `runner_id: 0`, `runner_name: ""`, sem nenhum passo, e o uso da execução com `total_ms: 0`.
  O `Claude Review` falha igual (runs 48 a 50).
- Nada no repositório mudou entre a #285 e a #286 que explique isso: a #286 é um merge de branch de
  feature, e o `ci.yml` só mudou depois (#138).

**Diagnóstico provável:** a conta ficou sem minutos do GitHub Actions para repositório privado e o
limite de gasto não deixa passar do incluído no plano (ou há pagamento pendente). É o padrão de
"job não iniciado": falha imediata, sem runner, sem passo, sem minuto cobrado. **Não confirmado:** a
mensagem exata aparece como anotação na página da execução (interface web), e o conector só lê a API
dos jobs, que não a traz.

Conta de apoio (estimativa, não medida): até a #285 foram ~285 execuções do CI, a ~7 min cobrados
cada (o GitHub arredonda cada job para cima, ao minuto: 6 + 1), mais os ~47 do `Claude Review`.
Dá na casa de 1.800 a 2.100 minutos no mês, que é a cota do plano Free para repositório privado
(2.000 min/mês; o Pro tem 3.000). A cota volta no início do próximo ciclo de cobrança da conta.

## O que muda

### 1. Confirmar o diagnóstico (Gabriel, 5 minutos)

1. Abrir uma execução recente (ex.: `https://github.com/GabrielFpaiva/dw-aprova/actions/runs/36536006696`)
   e ler a anotação do job. As mensagens conhecidas são "The job was not started because your account
   is locked due to a billing issue" e "…recent account payments have failed or your spending limit
   needs to be increased". Outra mensagem muda o diagnóstico (ver pergunta 4).
2. **Settings (da conta) → Billing and licensing → Usage**: filtrar por Actions e ver os minutos do mês
   e a data em que o ciclo recomeça.
3. **Billing → Budgets and alerts** (ou "Spending limits", conforme a interface da conta): ver se o
   orçamento de Actions está em US$ 0 com "parar ao atingir".
4. **Billing → Payment information**: cartão válido e sem cobrança recusada.
5. **Settings do repositório → Actions → General**: conferir que Actions está permitido (não é a causa
   provável, porque o job chega a ser criado, mas custa um clique).

Pela linha de comando, com `gh` autenticado como o Gabriel: `gh run view 36536006696` mostra a
anotação; `gh api repos/GabrielFpaiva/dw-aprova/actions/jobs/109300086781` mostra `runner_id: 0` e
`steps: []`.

### 2. Voltar a ter CI (escolher um; pergunta 1)

- **(a) Liberar gasto:** orçamento de Actions acima de zero, com alerta. O minuto de runner Linux
  padrão custa na casa de US$ 0,008 (valor da tabela pública que conheço; **conferir a tabela atual**
  em docs.github.com, seção de cobrança do Actions, antes de decidir).
- **(b) Esperar o ciclo virar:** volta sozinho no início do próximo ciclo, mas com o ritmo de 29/09
  (~135 execuções em ~10 horas, da #286 às 21h27 de 28/09 à #420 às 7h20 de 29/09, UTC) a cota acaba de novo em poucos dias.
- **(c) Plano Pro** (3.000 min): adia, não resolve, no ritmo atual.
- **(d) Runner próprio:** a suíte precisa de Docker Linux para o `supabase start`; num Mac com Apple
  Silicon funciona com Docker Desktop, mas o CI passa a depender da máquina ligada. Não recomendado
  como caminho principal.

### 3. Gastar menos minutos (vale em qualquer escolha acima)

Mudanças no `ci.yml`, todas sem tirar cobertura do código que mudou:

1. **`concurrency`** por branch com `cancel-in-progress: true` nos eventos `pull_request`: um push
   novo na PR cancela a execução anterior. No dia 29/09, várias PRs tiveram 2 a 4 execuções seguidas
   (ex.: #129 nas runs 386 e 388).
2. **Filtro de caminho:** PR que só muda `docs/**`, `*.md`, `design/**` (exceto o que a régua usa) não
   roda o `verify` nem o Docker. A #146 (só `docs/BACKLOG.md`) teria rodado os dois jobs inteiros.
   Com `paths-ignore` o check obrigatório (se houver proteção de branch) fica pendente para sempre;
   o jeito certo é um job curto de "mudanças" (`dorny/paths-filter` ou `git diff --name-only`) e os
   outros com `if:`.
3. **`api-docker-build` só quando `packages/api/**`, `bun.lock` ou o `Dockerfile` mudarem.**
4. **Suíte do celular (`test:e2e:celular`) só quando `packages/site/**` mudar.**
5. **Não repetir no push da `main` o que a PR acabou de rodar:** o merge dispara o CI de novo sobre o
   mesmo código (a PR já rodou contra a `main` de antes do merge). Proposta: manter o push da `main`
   só com o `api-docker-build` (o Render faz o mesmo build logo depois) e o `verify` num `schedule`
   diário. Ou manter como está, se o Gabriel preferir a garantia (pergunta 2).
6. **`Claude Review`:** já roda só na abertura; fica.

### Como ficou o bloco 3 (12/10)

- Job `mudancas` no começo: `git diff --name-only` da PR passa por
  `packages/api/scripts/ci/mudancas.ts` (com teste), que liga `codigo` (o `verify`), `api` (o Docker),
  `site` (a suíte do celular) e `workflows` (o `actionlint`). Docs, `*.md`, `design/**` e `.claude/**`
  não ligam nada; mudar `.github/**` liga tudo. Os outros jobs têm `needs: mudancas` e `if:`; pulado
  conta como sucesso no check, então uma proteção de branch não trava a PR de docs.
- `concurrency` por PR com `cancel-in-progress`; na `main`, um grupo por commit e nada cancelado.
- **Item 5 não entrou.** Desde 07/10 o `release.yml` sobe para produção o commit cujo CI de `push`
  na `main` terminou verde (`githubCiPassed`), e um CI com jobs pulados também termina verde. Pular o
  `verify` no push da `main` faria o release aplicar migration e subir um merge que ninguém testou
  junto. O push da `main` segue rodando tudo; mudar isso é decisão do Gabriel (`perguntas.md`).

### 4. O custo da suíte do celular (#138)

- O `verify` media 5 min 46 s sem ela (run #285). Com ela: build do Storybook (~20 s, pelo comentário
  do `playwright.celular.config.ts:8-9`; a #138 e o backlog falam em ~3 min para a suíte inteira) e as
  capturas a 390 e 768 px. **Não medido no CI**: nenhuma execução com a suíte teve runner.
- Estimativa por execução: `verify` ~9 min + Docker 1 min = **~10 min cobrados**, contra 7 antes
  (**+~40%**). No ritmo de 29/09 (~135 execuções em ~10 horas), isso é ~1.350 min, contra ~950 sem ela.
- Com os itens 1 a 4 do bloco anterior, uma PR de tela com dois pushes passa de ~40 min (2 execuções
  da PR + merge, cada uma com Docker) para ~20 min (1 execução da PR com o cancelamento, merge só com
  Docker quando a API mudou). Estimativa, a medir depois.
- A suíte fica: é o único teste do celular (N2).

### 5. Validação local enquanto não há CI

Até o CI voltar, a PR registra na descrição o que rodou localmente e a saída: `bun x biome check
--diagnostic-level=error .`, `bun x nx run-many -t tsc`, `bun test` **de dentro de `packages/api`**
(nunca da raiz, `CLAUDE.md`), testes do site, `site:test-e2e`, `test:e2e:2fa` e `test:e2e:celular`.
Foi o que as PRs de 29/09 fizeram; a proposta é tornar isso uma linha fixa no modelo de PR.

## Fora do escopo

- Limite diário de deploy da Vercel (task 39).
- Pôr a régua de fidelidade no CI (anotado na task 37).
- Trocar de provedor de CI.

## Perguntas em aberto

1. **Qual caminho para voltar a ter CI?** Proposta: (a) orçamento de US$ 10/mês para Actions com
   alerta em 75%, mais as reduções do bloco 3. Pelas estimativas acima, as reduções cabem o uso de
   um mês normal dentro da cota, e o orçamento cobre dias como 29/09.
2. **CI completo no push da `main`?** Proposta: não; `verify` diário por `schedule` e no push só o
   Docker quando a API mudar. O risco é um merge de duas PRs que passam sozinhas e quebram juntas; o
   `schedule` pega em até um dia, e o `merge queue` do GitHub resolveria de vez (fora do plano Free
   para repositório privado de usuário, não confirmado).
3. **A proteção de branch da `main` exige o check do CI?** Não consegui ler pelo conector. Se exigir,
   as PRs de 29/09 foram mescladas por cima (admin); com o filtro de caminho, o check tem de sempre
   concluir (job de "mudanças"), senão PR de docs fica travada.
4. **Se a anotação não for de cobrança** (ex.: "no runner matching labels", Actions desativado por
   política): o diagnóstico muda; a proposta é reabrir a task com a mensagem.

## Pronto quando

- A causa confirmada, com a mensagem da anotação, registrada nesta spec (seção "Como é hoje").
- Uma PR de teste (pode ser a que muda o `ci.yml`) roda os dois jobs com runner e passa, com a suíte
  do celular; o tempo real do `verify` com o celular anotado aqui no lugar da estimativa.
- O `ci.yml` com `concurrency` e os filtros por caminho do bloco 3 (os aceitos), e uma PR só de docs
  concluindo em menos de 1 min com o check verde.
- Orçamento e alerta configurados (se for o caminho), com print ou nota na PR.

## Tamanho e dependências

Pequena (a parte de configuração é do Gabriel; o `ci.yml` é uma PR curta). Não depende de nada.
Destrava a verificação automática de todas as outras tasks.
