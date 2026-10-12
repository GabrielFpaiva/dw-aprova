# 25 · Hub · Permissões do usuário (D03) — design

> Linha 25 do `docs/BACKLOG.md` ("melhor depois da 07"; a 07 está entregue, #101 e #104) e a pendência
> `permissoes-do-usuario` de `site/lib/hub/pendencias.ts` ("A tela de perfil e permissões do usuário, 63 do
> mapa"). Spec escrita em 12/10 pelo pipeline; **as decisões de produto estão em "Perguntas" e esperam o
> Gerente.**

## Como é hoje

- **A API já troca o papel.** `PATCH /equipe/:id/papel` → `EditarPermissoes`
  (`equipe/usecases/EditarPermissoes.ts`), só o Gerente, papel novo de `PAPEIS_CONVIDAVEIS` (corretor,
  correspondente, Gerente, financeiro). Recusa: `ULTIMO_GERENTE` (409, rebaixar o último Gerente),
  `CARTEIRA_NAO_VAZIA` (409, corretor com carteira, que precisa ser transferida antes, `POST
  /equipe/:id/carteira`), `PROCESSOS_NAO_VAZIOS` (409, correspondente com processo aberto). Quem deixa de
  ser correspondente devolve as triagens delegadas ao Gerente (task 62). Audita `{ de, para }`.
- **A tela não chama.** Na D03 (Equipe, `JK41B`/`Hznv4`), a leitura oferece `PERMISSOES` só na linha do
  Gerente e do financeiro (`DrizzleLeiturasDoHub.ts`, `acoes` da equipe), e o clique leva à G06
  (`EquipeConectada.tsx`, `pendente('permissoes-do-usuario')`). Corretor e correspondente têm
  `REDISTRIBUIR` no lugar (task 26).
- **O papel vale na requisição seguinte.** O token só diz quem é; o middleware lê o papel e o `ativo` em
  `usuario` a cada requisição (`shared/http/middlewares/Authentication.ts`, `shared/auth/PerfilDeAcesso.ts`).
  Trocado o papel, a pessoa logada já age com o novo na próxima chamada à API: a tela aberta segue com o
  menu do papel antigo até reler o `/equipe/me`, e as ações do papel antigo passam a dar 403.
- **A API aceita o mesmo papel.** `EditarPermissoes` não confere se `papel` mudou: grava, e audita
  `{ de, para }` iguais.
- **Não há "permissão" além do papel.** O Hub não tem permissão por ação; o que a pessoa faz sai do papel
  (`papeis` de cada usecase). A tela 63 do mapa ("perfil/permissões") é, na prática, trocar o papel.
- **Pen:** não há nó da tela 63. A D03 tem os diálogos D03.1 a D03.5 (desativar, convidar, reenviar).

## O que muda (proposta)

- **Diálogo "Trocar papel"** sobre a D03, na casca dos diálogos da equipe (como o D03.1), e não uma tela
  nova: título "Trocar o papel de <nome>", um seletor de papel (os quatro de `PAPEIS_CONVIDAVEIS`, com o
  atual marcado), uma nota do que muda ("<nome> passa a usar o Hub como <papel> na próxima tela que abrir.")
  e "Voltar" / "Trocar papel". O botão fica desligado enquanto o papel escolhido for o atual.
- **A API recusa a troca vazia:** `EditarPermissoes` com o papel atual responde `PAPEL_SEM_MUDANCA` (409),
  sem gravar nem auditar. Hoje ela grava e deixa na trilha um `editar_permissoes` com `de` e `para` iguais
  (review da #251). O botão desligado é o caminho; a recusa é a rede.
- **Em toda linha ativa**, e não só na do Gerente e do financeiro: a leitura passa a oferecer `PERMISSOES`
  para os quatro papéis (pergunta 2). O corretor com carteira e o correspondente com processo abrem o
  diálogo com a nota de que precisam passar a carteira/os processos antes, e o botão desligado; a recusa da
  API (`CARTEIRA_NAO_VAZIA`, `PROCESSOS_NAO_VAZIOS`) fica como rede.
- **A própria linha** (o Gerente trocando o próprio papel): oferecer, porque `ULTIMO_GERENTE` já protege o
  caso perigoso (pergunta 3). Depois do `PATCH` ele já não é Gerente, e reler a D03 daria 403. Por isso o
  sucesso na própria linha **não relê a equipe**: relê o perfil (`/equipe/me`) e leva à raiz do Hub do
  papel novo, com o aviso "Agora você usa o Hub como <papel>." (review da #251).
- Erros: `ULTIMO_GERENTE` → "A equipe precisa de pelo menos um Gerente."; carteira/processos → o texto da
  nota; os de sempre pelo `mensagemDoErro` da equipe.
- Sai a pendência `permissoes-do-usuario` (o `pendencias.test.ts` a usa de exemplo: trocar por outra que fica).
- **Pen antes do código:** frame **D03.6 · Trocar papel**, clonado do D03.1, no grupo `gerente`.

## Fora do escopo

- Permissão por ação (perfil customizado). Não existe no domínio, e o papel cobre o que o Hub faz hoje.
- Editar nome, e-mail ou CRECI de outra pessoa (o convite e o próprio perfil cuidam disso).

## Perguntas (para o Gerente)

1. **Diálogo sobre a D03 ou tela própria (63)?** Proposta: diálogo; a única coisa a escolher é o papel.
2. **"Permissões" em toda linha?** Proposta: sim, com o caso da carteira/processos dito no diálogo; hoje só
   Gerente e financeiro têm o botão, e trocar um corretor para correspondente não tem caminho.
3. **O Gerente troca o próprio papel?** Proposta: sim, com a trava do último Gerente.
4. **Rótulo do botão:** "Permissões" (como o pen) ou "Trocar papel"? Proposta: "Trocar papel", que diz o
   que acontece.

## Pronto quando

- Story do D03.6 com `fidelity`, e `bun fidelity --group gerente` com 0.
- Teste de componente do diálogo (papel atual marcado; botão desligado com carteira e com o papel atual
  escolhido); e2e com `page.route` (abre, troca, a linha relida com o papel novo; `ULTIMO_GERENTE` com o
  texto; o Gerente que se rebaixa sai para a raiz do papel novo, sem reler a D03).
- Teste do usecase: o mesmo papel é `PAPEL_SEM_MUDANCA`, sem evento na trilha.
- **O que a pessoa com a sessão aberta vê:** na próxima chamada, o papel novo. A ação que era do papel
  antigo volta 403 e a tela cai no "sem permissão" de sempre; ao reler o `/equipe/me` (navegar, F5), o menu
  é o do papel novo. Um teste do middleware (ou do e2e com a API falsa) afirma o 403 na chamada seguinte.
- Teste da leitura da equipe (as `acoes` novas por papel), se a pergunta 2 for sim.
- `/revisar-pr`.

## Tamanho

Pequena-média: a API existe; tela, leitura e pen.

## Como fechou (12/10)

As quatro propostas foram decididas pelo Gabriel em 12/10.

- **Diálogo D03.6 · Trocar papel** (`ifutS`, `gerente/TrocarPapel.tsx`): os quatro papéis, com o de hoje
  marcado. O botão desliga enquanto o papel escolhido é o mesmo. O texto diz que a troca vale no próximo
  clique, porque a API lê o papel do banco a cada requisição.
- **Toda linha ativa** tem "Trocar papel" (`PERMISSOES` na leitura da equipe). O corretor com carteira e o
  correspondente com processo abrem o diálogo com o campo e o botão desligados, e o texto manda passar a
  carga pelo "Redistribuir". As recusas da API (`CARTEIRA_NAO_VAZIA`, `PROCESSOS_NAO_VAZIOS`,
  `ULTIMO_GERENTE`) também viram texto, como rede de segurança.
- **O próprio Gerente** troca o próprio papel. Se deixa de ser Gerente, volta ao início do Hub.
- Com três ações na linha, a coluna AÇÕES do D03 vai de 190 a 280 px. Os seis frames D03 mudaram junto, e
  a rolagem do desktop estreito (#235) aumentou o mesmo tanto. A A11 do admin continua com duas ações.
