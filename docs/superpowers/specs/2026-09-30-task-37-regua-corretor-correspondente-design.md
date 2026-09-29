# 37 · Hub · Régua de fidelidade dos grupos `corretor` e `correspondente` — design

> Vem do `docs/BACKLOG.md` (linha 37 e o parágrafo "A 36 e a 37 fecham a régua das telas da
> supertask, que nenhuma PR de 29/09 rodou") e da regra do `CLAUDE.md` ("A entrega de uma task de
> telas fecha com `bun fidelity --group <g>` saindo com código 0"). O passo final da supertask pedia
> os dois grupos (`2026-09-29-supertask-reuniao-corretor-correspondente.md:306`).
>
> **Estado:** proposta, não implementada. **Dono sugerido:** sem dono; precisa do Mac com o app Pen,
> então na prática Gabriel ou quem ele sentar na máquina.

## Como é hoje

### A régua

- `bun fidelity --group <g>` (`scripts/fidelity/run.ts:5-9`) constrói o Storybook estático
  (`fidelity.config.json`, `storybook.build`), captura cada story com `parameters.fidelity = { pen,
  kind }` e compara com `design/telas/<pen>.png`.
- Limiar: tela 0,85, componente 0,90 (`run.ts:27-29`). A tela é capturada no tamanho do PNG alvo
  (`run.ts:239-242`).
- **Reprova** (`scripts/fidelity/gate.ts:7-10`, `:37-51`): score abaixo do limiar, erro, story sem
  alvo, e nó do grupo sem story ou sem PNG. Componentes entram em todo grupo (`gate.ts:25-33`).
- As saídas de exceção são `scripts/fidelity/allowlists.ts` (tiles, limiar, congelamento), todas
  "raras, datadas e com `why`", e hoje só há a da G05.
- Exportar alvo fala com o app Pen por MCP: o binário padrão é o do macOS
  (`scripts/fidelity/pen.ts:26-28`, `/Applications/Pen.app/…/mcp-server-darwin-arm64`), com o `.pen`
  aberto no app. `list` e `node` leem o JSON sem o app.
- `design/fidelity/` (Storybook estático, capturas, placar) está no `.gitignore`: não há placar
  anterior guardado para comparar.

### Os grupos

Conferido na `main` (`dd3dd749`): os 32 nós do grupo `corretor` e os 9 do `correspondente` têm story
com `parameters.fidelity` e PNG alvo. Os alvos são de 25 a 28/09 (`git log` de `design/telas/`),
anteriores a todas as PRs de 29/09 (#129 a #145).

### O que já se sabe que vai reprovar

Pelo que as PRs de 29/09 mudaram nas telas e o pen não acompanhou (detalhe e ids na spec da task
36):

| Mudança | Telas do grupo atingidas |
|---|---|
| Navbar sem sino e sem busca global (#134) | **todas** as 41 telas (a navbar está em todas) |
| Filtros e buscas escondidos (#134) | B01, B02, B03, B04 (2), B05, B06, B11, C01 |
| Selo `warn` em `$warn-dark` e `$text-muted` mais escuro (#138) | toda tela com texto `muted` (o delta de cor é pequeno; pode passar no limiar) e as que têm selo warn |
| B09 em modal (#114, pendente desde 28/09) | B09 `UpAcZ` |
| Passos da 1D (#144) | B07 `rvS1t`, B12 `AUSgi`, C06 `JD0Ua` |
| Texto neutro do cabeçalho (#140) | C02 `D9JHcC` (hoje a story ainda reproduz o texto velho, para bater) |
| Tempo médio "da análise à primeira resposta" (#131) | C06 (a story ainda diz "à conformidade") |
| Aba Histórico escondida (#134) | C02 |
| Animações (#145) | nenhuma, se o `MotionConfig skipAnimations` do preview (`packages/site/.storybook/preview.tsx:29`) seguir valendo; as stories `ComMovimento` não declaram `fidelity` |

Não sei o placar antes de rodar: o que está acima é o que muda, não o que cai abaixo de 0,85.

## O que muda

Nada de código de produto por princípio. A task é **rodar, corrigir e fechar**:

1. **Pré-requisito: a task 36** aplicada no pen (tokens, navbar, filtros, textos, A10, B09 em modal,
   frames de celular) e os alvos re-exportados.
2. Na máquina com o app Pen, de uma `main` atualizada:
   - `bun install`;
   - `bun fidelity:pen export --group corretor` e `--group correspondente` (re-exporta todos os
     alvos do grupo contra o pen novo);
   - `bun fidelity --group corretor` e `bun fidelity --group correspondente`.
3. Para cada reprovação, na ordem da regra do `CLAUDE.md` e da skill `fidelity`:
   - ler o nó (`bun fidelity:pen node <id> --depth 3`) e o delta do placar;
   - se o código diverge do pen sem motivo registrado: corrigir o código **com token**
     (`tokens.css`, escala), nunca com valor arbitrário do Tailwind;
   - se o pen está errado contra uma decisão registrada: corrigir o pen (volta à 36);
   - se a diferença é dado dinâmico legítimo: entrada em `ITEM_TILE_ALLOWLIST` com data e `why`;
   - `ITEM_THRESHOLD_OVERRIDES` e `ITEM_PASS` só com o ok do Gabriel, e cada um vira pergunta na PR.
4. As stories que hoje reproduzem texto velho para bater com o pen (C02 `Processo.stories.tsx:22-23`,
   C06 `Disponibilidade.stories.tsx:20`) passam ao texto do código na mesma PR da 36; se ficaram
   para trás, entram aqui.
5. Os nós novos da 36 (B09.1, B09.2 e os de celular) entram no `fidelity.config.json` e passam
   pela régua aqui.
6. O placar final (o resumo que o `run.ts` imprime, item a item) vai na
   descrição da PR. Os PNGs de `design/telas/` mudados vão no commit.

## Fora do escopo

- Grupos `admin`, `dono`, `titular`, `perfil` e `acesso`: cada um tem as suas mudanças de 29/09
  (A10, A11/D03, A01), e cabem numa task igual a esta. Proposta na pergunta 2.
- Rodar a régua no CI: exportar alvo depende do app Pen no macOS, mas a comparação com os PNGs já
  versionados em `design/telas/` não depende (constrói o Storybook e captura com o Playwright). Pôr
  `bun fidelity --group …` no CI é ideia para depois da task 38 (o CI hoje não tem runner).
- Qualquer mudança de comportamento: se um fix de fidelidade pedir, sai da task.

## Perguntas em aberto

1. **Divergência de produto contra o pen** (ex.: o código tem uma coluna que o pen não tem porque a
   decisão veio depois): corrigir o pen (proposta) ou congelar com `ITEM_PASS`? Proposta: o pen,
   sempre; congelar só o que tem data para sair.
2. **Rodar os outros grupos junto?** Proposta: `dono` e `admin` na mesma sessão com o app aberto
   (custa pouco a mais e fecha a A10, a A11 e a D03 da 36), mas em PR separada, para esta fechar só
   com os dois grupos pedidos.
3. **Frames de celular no grupo `corretor`/`correspondente`?** Proposta: sim, se a 36 os criar; se o
   Gabriel decidir não desenhar o celular, ficam só no `e2e/storybook/celular.spec.ts`.

## Pronto quando

- `bun fidelity --group corretor` sai com código 0.
- `bun fidelity --group correspondente` sai com código 0.
- Nenhuma entrada nova em `allowlists.ts` sem data e `why`; nenhum `ITEM_PASS` sem ok do Gabriel.
- Os PNGs de `design/telas/` dos 41 nós (mais os novos) re-exportados do pen da 36.
- O placar dos dois grupos na descrição da PR, e o comando para reproduzir.
- `bun run test:e2e:celular` (em `packages/site`) passa: um fix de fidelidade não pode quebrar o
  celular.
- `/revisar-pr` sobre o diff (se houver código).

## Tamanho e dependências

Média: o tempo é o de corrigir o que reprovar, que não dá para saber antes de rodar. Depende da 36 e
do Mac com o app Pen. Vem antes de qualquer tela nova do corretor ou do correspondente (BACKLOG,
parágrafo depois da tabela).
