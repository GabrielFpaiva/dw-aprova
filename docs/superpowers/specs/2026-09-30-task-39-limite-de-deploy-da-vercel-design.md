# 39 · Infra · Limite diário de deploy da Vercel — design

> Origem: `docs/BACKLOG.md:117` e a descrição da task 39 no ClickUp ("o plano Hobby limita os deploys
> por dia; num dia de muitos merges, como 29/09, a ponta da `main` pode ficar sem publicar").
>
> **Proposta, não implementada.** Dono sugerido: Gabriel (é dele a conta da Vercel e a decisão de
> plano).

## Como é hoje

**O que está no repositório**

- Não há `vercel.json` em lugar nenhum: nem na raiz nem em `packages/site`. A configuração do
  projeto (diretório raiz, comando de build, branch de produção, prévias) vive só no painel da
  Vercel.
- A Vercel publica `packages/site` (`docs/estado-do-projeto.md:253-254`). O diretório raiz
  configurado no painel **não foi confirmado** daqui.
- O `packages/site` não importa nada de outro pacote do monorepo: não há dependência `@dw-aprova/*`
  no `packages/site/package.json`, e nenhum import sai de `packages/site`. A API (`packages/api`)
  vai para o Render (`render.yaml`), que tem o próprio gatilho (`autoDeployTrigger: commit`).
- A arquitetura conta com a prévia por PR: "A Vercel cria preview por PR sozinha"
  (`2026-09-02-dw-aprova-arquitetura-design.md:41,222`).
- O único uso de `VERCEL_ENV` no código é separar produção de prévia na G06
  (`packages/site/next.config.ts:4-10`, `lib/hub/ambiente.ts`, spec
  `2026-09-25-hub-ainda-nao-implementado-design.md:67`).

**O autor do commit da ponta**

O CLAUDE.md exige que o último commit de cada push tenha autor e committer
`Gabriel Fernandes Paiva <gabrielpurse006@gmail.com>`: "o Vercel (plano Hobby) só faz o deploy quando
o autor do commit da ponta é membro do time" (`CLAUDE.md:30-32`). O sintoma já apareceu como
"Deployment was blocked" (`docs/estado-do-projeto.md:253-254`). No plano Hobby o time é só o dono
da conta, então todo push cujo commit da ponta é de outra pessoa (Pablo, Cauet, um agente) não
publica. As mesclagens de PR na `main` saem com o autor `Gabriel Fernandes
<…+GabrielFpaiva@users.noreply.github.com>` (conferido em `git log --first-parent origin/main`).

**O volume de 28 e 29/09** (horário de Brasília, pela `origin/main`)

| Dia | Commits comuns | PRs mescladas | `origin/main` mesclada numa branch |
|---|---|---|---|
| 28/09 | 182 | 39 | 20 |
| 29/09 | 128 | 18 | 31 |

- Cada PR mesclada é um deploy de produção.
- Cada push numa branch com PR aberta é um deploy de prévia. Todo "Merge remote-tracking branch
  'origin/main' into …" subiu num push, e em 29/09 foram 31 deles. O número de pushes não fica no
  git, então **o total de deploys do dia não foi confirmado**; mas as prévias passam de longe as
  18 publicações de produção.
- Dos commits da `main` (primeiro pai) em 29/09, 17 mexeram em `packages/site` ou nos arquivos da
  raiz que o build dele lê (`package.json`, `bun.lock`, `tsconfig.json`), e 1 não mexeu. Em 28/09 a
  conta foi 35 contra 6. Pular deploy da `main` que não mexe no site economiza pouco. Pular prévia
  de branch que só mexe na API economiza mais.

**O limite em si.** A task parte de que o Hobby tem um teto de deploys por dia. **O número não foi
confirmado aqui:** a página de limites da Vercel (`vercel.com/docs/limits`) está bloqueada na rede
deste ambiente. Também não foi confirmado:
- se o teto conta prévia e produção juntas;
- se um build pulado pelo "Ignored Build Step" entra na conta;
- o que acontece com o deploy que passa do teto: fica na fila para o dia seguinte ou é recusado.

O Gabriel confere no painel (Settings → Usage, ou a mensagem do deploy recusado) antes de escolher.

## O que muda

Quatro alavancas, da mais barata para a mais cara. Elas se somam.

### 1. Menos pushes em branch com PR aberta (processo, sem código)

- **Não mesclar a `main` na branch só para atualizar.** Mesclar a `main` só quando há conflito ou
  quando a PR vai ser mesclada em seguida. Em 29/09 foram 31 dessas mesclagens.
- **Empurrar em lote.** Juntar os commits de uma rodada de review (`fix: address the review of #N`)
  num push só, e não um push por achado.
- **Agrupar a mesclagem na `main`.** Num dia de supertask, várias PRs pequenas podem ser mescladas
  numa branch de integração e ir para a `main` numa PR só. Custa o histórico por PR e o review
  isolado, então fica para dias de pico.

Entra no CLAUDE.md, na seção de convenções, como uma linha: "Não mescle a `main` na branch só para
atualizar: cada push numa PR aberta é um deploy de prévia na Vercel, e o plano Hobby tem teto
diário (task 39)."

### 2. Prévia só quando o site muda (`vercel.json`)

Um `vercel.json` no diretório raiz do projeto da Vercel, com um comando que pula o build quando
nada que o site lê mudou:

```json
{
  "ignoreCommand": "git diff --quiet HEAD^ HEAD -- . ../../package.json ../../bun.lock ../../tsconfig.json"
}
```

- O nome da chave (`ignoreCommand`) e o contrato de saída ("código 0 pula o build, 1 constrói") são
  o comportamento documentado da Vercel pelo que se sabe hoje. **Não foi possível conferir na doc
  daqui**: conferir antes de mesclar. O mesmo comando pode ir no painel, em "Ignored Build Step",
  sem arquivo no repositório.
- Os caminhos acima valem se o diretório raiz do projeto for `packages/site`. Se for a raiz do
  repositório, o arquivo vai para a raiz e os caminhos perdem o `../../`.
- `HEAD^` só compara com o commit anterior. Numa branch com vários commits num push, o último pode
  não mexer no site e os anteriores sim: o build seria pulado sem motivo. A Vercel expõe, no build,
  o SHA do deploy anterior da branch (`VERCEL_GIT_PREVIOUS_SHA`, **não confirmado**). Com ele o
  comando vira um script `packages/site/scripts/pular-build.sh`, que compara com esse SHA e constrói
  quando ele não existe (primeiro deploy da branch, ou clone raso sem o commit).
- **Ganho esperado:** as prévias de PR só de API (financiamento, notificação, migrations). Na
  `main`, quase nada (17 de 18 commits de 29/09 mexeram no site).
- **Risco:** se o build pulado contar no teto, o ganho é zero. Por isso a pergunta 2 vem antes.

### 3. Sem prévia (deploy só da `main`)

Desligar a prévia das branches e publicar só a `main`, pelo painel (Settings → Git) ou pelo
`vercel.json`:

```json
{
  "git": { "deploymentEnabled": { "main": true } }
}
```

- A chave `git.deploymentEnabled`, com mapa de branch, é o que se sabe da doc hoje. **Não foi
  confirmado daqui** se uma branch fora do mapa fica desligada ou se é preciso `"*": false`.
- **Perde:** a prévia por PR que a arquitetura prometia (`…arquitetura-design.md:41`). Nenhum passo
  do fluxo de hoje depende dela: o review é pelo `/revisar-pr` e os E2E rodam local; o teste do
  P.O. é em produção. Quem conferia tela na prévia passa a conferir na story ou no `bun run dev`.
- Com isto, a regra do autor da ponta (CLAUDE.md) passa a valer só para o que vai à `main`: as
  mesclagens de PR já saem com o autor do Gabriel.

### 4. Upgrade de plano

- O plano pago da Vercel tem teto de deploy maior e aceita membros no time. Com Pablo e Cauet no
  time, a regra do autor da ponta deixa de existir, e o CLAUDE.md perde a seção.
- **O preço e os limites não foram confirmados** (a página de preços também está bloqueada daqui).
  O Gabriel confere na conta.
- É a única alavanca que resolve as duas dores (teto e autor) sem mudar como o time trabalha.

## Recomendação

1 agora, que é só hábito, e 3 junto: a prévia não é usada no fluxo de hoje, e desligá-la corta a
maior parte dos deploys. A 2 fica de reserva: só vale se o build pulado não contar no teto, e ela
fica redundante com a 3. A 4 entra quando entrar gente no time ou a regra do autor começar a
atrasar entrega.

## Fora do escopo

- O CI do GitHub sem runner (task 38). Um deploy pela CLI da Vercel dentro do GitHub Actions
  (`vercel deploy --prebuilt`) é outro caminho para controlar quando publica, mas depende do CI
  voltar a rodar.
- O deploy da API no Render, que não tem esse teto e sobe a cada commit da `main`.
- Reescrever o histórico ou mudar a regra do autor da ponta.

## Perguntas em aberto (para o Gabriel)

1. **Qual é o teto, e ele conta prévia?** Proposta: conferir em Settings → Usage e anotar o número
   nesta spec e no CLAUDE.md, com a data. Sem isso, o resto é chute.
2. **Build pulado conta no teto?** Proposta: testar com uma PR só de API depois de pôr o "Ignored
   Build Step" no painel (sem commit) e olhar se o deploy aparece como "Canceled" na conta do dia.
3. **Alguém usa a prévia?** Proposta: desligar (alavanca 3). Se o P.O. quiser uma prévia antes de
   produção, fica uma branch `homologacao` no mapa do `deploymentEnabled`, e não uma prévia por PR.
4. **Qual é o diretório raiz do projeto na Vercel?** Proposta: conferir no painel. Ele decide onde
   o `vercel.json` mora.
5. **Upgrade agora?** Proposta: não, enquanto 1 e 3 resolverem. Rever quando Pablo ou Cauet
   precisarem publicar sem passar pelo Gabriel.

## Pronto quando

- O teto e o que ele conta estão anotados nesta spec, com a data da conferência.
- A alavanca escolhida está aplicada. Se for pelo painel, a spec diz qual opção foi ligada. Se for
  pelo `vercel.json`, o arquivo está no diretório raiz do projeto, com um comentário no PR dizendo
  qual chave foi conferida na doc.
- **Prova da alavanca 3:** um push numa branch com PR aberta não gera deploy na Vercel (a PR não
  ganha o comentário ou o check da Vercel), e a mesclagem seguinte na `main` publica.
- **Prova da alavanca 2 (se entrar):** uma PR só de `packages/api` aparece como pulada, e uma que
  mexe em `packages/site/app` constrói. O script de comparação tem um teste em bash com um
  repositório temporário: sem SHA anterior, constrói; com mudança só em `packages/api`, pula.
- O CLAUDE.md tem a linha da alavanca 1 e, se a 3 entrar, a regra do autor diz que vale para o push
  que vai à `main`.
- Num dia de muitas mesclagens, a ponta da `main` publica. Conferir no painel, no dia seguinte ao
  próximo pico.

## Tamanho e dependências

**Pequena.** É configuração e processo, sem código de produto. Depende só do acesso do Gabriel ao
painel. Nenhuma migration. Conversa com a 38 (CI), se um dia o deploy passar a sair do Actions.
