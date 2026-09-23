# Regras operacionais (G05) — tela e escrita auditada

> Desenhado em 2026-09-23. Task: *Hub · Regras operacionais (G05): tela e escrita auditada*, que
> saiu de *API · Rotinas periódicas* (`86e3b2ykg`, PR #42).
> Contexto: tela `G05 · Configurações gerais e regras operacionais` (`RbIGx`) em
> `design/dw-hub.pen`, spec `2026-09-22-rotinas-periodicas-design.md` (seção da tabela) e
> `2026-09-18-auditoria-design.md`.

## O problema

A `regra_operacional` existe desde a migration 0017, com uma linha só e dois prazos, e as rotinas
já leem dela. Mas ninguém escreve: não há rota nem tela, e a tabela está vazia em todo ambiente,
valendo os padrões do pen. A `G05` diz o contrário — *"Só o administrador geral edita, e cada
mudança vai para a auditoria"* — e mostra mais doze valores, a maioria hoje constante no código ou
sem regra nenhuma por trás.

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| O que fica editável | **só o que alguma regra lê**; o resto aparece com o valor vigente, bloqueado, "fixo por enquanto" | controle que não muda nada é tela mentindo; cada valor destrava quando uma regra passar a lê-lo (critério da task) |
| Lead sem contato (2 d) e exigência (5 d) viram alerta? | **não nesta task** | não estão entre os sete alertas da `G04`; virar alerta pede tipo novo na `G04` e texto no `G02`. Esta task é tela e escrita |
| Onde mora | agregado **`RegraOperacional`** em `packages/api/src/regra/` | é o padrão do projeto; cada regra futura entra como coluna tipada com `CHECK`, junto de quem a lê |
| Histórico | **a `evento_auditoria`**, com `dados: { antes, depois }` | a spec da auditoria decidiu que toda escrita passa por ela; tabela de versões seria segunda fonte |
| Salvar sem mudança | **não grava nem audita**: a API recusa com `REGRAS_SEM_MUDANCA` e a tela nem habilita o botão | evento de "mudou nada" é ruído na A12 |
| Dois administradores ao mesmo tempo | **conflito explícito** pela `atualizada_em` | sem isso, o segundo Salvar desfaz o primeiro sem que ninguém veja |

Descartados: tabela chave/valor (perde `CHECK` e tipo por coluna, para ganhar flexibilidade que
dois ou três valores não pedem) e tabela de histórico própria (duplica a auditoria).

## O que cada valor da G05 vira

| Bloco | Valor (pen) | Hoje | Nesta task |
|---|---|---|---|
| Prazos | Lead sem contato · 2 d | constante `PRAZO_DE_CONTATO_MS` **duplicada** em `DrizzleLeiturasDoHub` (A02) e `DrizzleLeiturasDoCorretor` (B01) | **editável**: coluna nova, as duas leituras passam a ler da tabela |
| Prazos | Processo parado na Caixa · 10 d | lido pela rotina | **editável** |
| Prazos | Cliente sem contato · 7 d | lido pela rotina | **editável** |
| Prazos | Prazo para responder exigência · 5 d | nenhuma regra conta prazo de exigência | bloqueado |
| Documentos | Acesso do corretor após o fim · 30 d | `DIAS_DE_ACESSO_APOS_ENCERRAMENTO`, calculado na leitura | bloqueado — ver abaixo |
| Documentos | Tamanho máximo por arquivo · 10 MB | `TAMANHO_MAXIMO_DOCUMENTO` + `file_size_limit = "10MiB"` do bucket | bloqueado — ver abaixo |
| Distribuição | Correspondente automático | sempre ligado (`EscolherCorrespondente`) | bloqueado, ligado |
| Distribuição | Corretor pode trocar correspondente | não existe: trocar é redistribuição, do administrador | bloqueado, desligado |
| Distribuição | Lead sem código vai para a fila | a distribuição padrão é de outra task | bloqueado, como o pen mostra |
| Distribuição | Corretor libera lead bloqueado | `LiberarContinuacao` já exige motivo e audita | bloqueado, ligado |

**Lead sem contato entra, apesar de não estar na tabela.** A regra da task é "entra quando alguém
passar a lê-lo", e ele já é lido — só que de uma constante escrita duas vezes, com o comentário
*"enquanto a G05 não é editável"*. Passar as duas leituras para a tabela resolve a duplicação e
cumpre a promessa dos comentários.

**Por que os 30 dias não destravam aqui.** O prazo é calculado na leitura a partir de
`negociacao.encerrada_em`. Baixá-lo de 30 para 15 cortaria na hora o acesso de quem está no dia
20 — o contrário do aviso da própria tela (*"Mudar prazo não mexe no que já está em
andamento"*). Destravar pede decidir se o prazo é fotografado no encerramento; é task própria.

**Por que os 10 MB não destravam aqui.** O limite existe em três lugares: o Zod da API, a
verificação do storage e o `file_size_limit` do bucket no Supabase. Subir o valor na tela sem
subir o do bucket faz o upload falhar no storage com erro que a tela não explica.

**Os valores bloqueados, com o estado de cada interruptor, vêm da API**, não da tela: o
`VerRegrasOperacionais` devolve `prazos` (editáveis), `fixos` e `distribuicao` (bloqueados). Os
fixos saem das constantes que as regras de fato usam (`DIAS_DE_ACESSO_APOS_ENCERRAMENTO`,
`TAMANHO_MAXIMO_DOCUMENTO`); o de exigência, que nenhuma regra usa, é o valor do pen, declarado
como tal. Quando um valor destravar, ele passa de `fixos` para `prazos`.

**Divergência declarada no interruptor "Corretor pode trocar correspondente":** o pen o desenha
ligado, e ele sai desligado — trocar não existe para o corretor (é redistribuição, do
administrador). A tela mostra o que o sistema faz.

## A tabela (migration 0019)

`regra_operacional` ganha:

| Coluna | Tipo | Para quê |
|---|---|---|
| `lead_sem_contato_dias` | integer, não nulo, default 2 | o prazo da A02 e da B01 |
| `atualizada_por` | uuid, anulável, FK `usuario` | o "alterado por …" da tela e da mensagem de conflito; nulo enquanto ninguém salvou |

O `CHECK` de prazos positivos passa a cobrir as três colunas e ganha teto: **1 a 365 dias**.
Prazo de alerta acima de um ano não é regra operacional, é desligar o alerta — e isso é a `G04`.

`evento_auditoria.entidade_id` é `uuid not null`, e a linha única tem `id = 1` (smallint). O evento
usa um uuid fixo, `REGRA_OPERACIONAL_ID`, declarado ao lado do agregado com o comentário de por
que existe. Mudar o `id` da tabela para uuid mexeria na migration 0017 e no `CHECK` da linha única
para ganhar nada.

## Módulo `packages/api/src/regra/`

No molde de `jornada/`:

```
entities/      RegraOperacional.ts (+ .test.ts)
errors/        REGRA_FORA_DO_INTERVALO · REGRAS_SEM_MUDANCA · REGRAS_ALTERADAS_POR_OUTRO
repositories/  RegrasOperacionais (token) + Drizzle*
usecases/      VerRegrasOperacionais · EditarRegrasOperacionais
handlers/      internal.ts
registry.ts
```

O repositório `RegrasOperacionais` **se muda de `rotina/` para cá**; a rotina passa a importá-lo de
`@regra/repositories`. O token ganha `salvar(regra, tx)` e o `prazos()` passa a devolver os três
prazos. `PRAZOS_PADRAO` vem junto e continua sendo o que vale sem linha.

**Entidade `RegraOperacional`.** Guarda os três prazos, `atualizadaEm` e `atualizadaPor`. `alterar(novos, por,
em)` valida o intervalo (`REGRA_FORA_DO_INTERVALO`, com o campo), devolve só os campos que mudaram
e não toca nada se a lista vier vazia.

**`VerRegrasOperacionais`** — `ADMIN_GERAL`, `somente-leitura`. Devolve `prazos` (os três
editáveis), `fixos`, `distribuicao`, `atualizadaEm` e o nome de quem alterou por último (os dois
nulos antes do primeiro Salvar).

**`EditarRegrasOperacionais`** — `ADMIN_GERAL`, `registra`, nome `editar_regras_operacionais`.

- Entrada: os três prazos e a `atualizadaEm` que a tela leu (nula se leu os padrões).
- Na transação: lê a linha com `for update`; se a `atualizadaEm` do banco não bate com a enviada,
  `REGRAS_ALTERADAS_POR_OUTRO` (409), com quem alterou e quando.
- Sem linha ainda, `for update` não tem o que travar: o primeiro Salvar é `insert … on conflict
  (id) do nothing`, e se o insert não inseriu, outro administrador salvou primeiro — o mesmo 409.
- Nada mudou: `REGRAS_SEM_MUDANCA` (422), sem gravar e sem evento. Não dá para devolver sucesso
  calado: o `Handler` de um usecase `registra` recusa terminar sem evento
  (`AUDITORIA_NAO_REGISTRADA`), e isso é bom — a tela já não deixa chegar aqui, com o Salvar
  desabilitado enquanto nada mudou.
- Mudou: upsert da linha `id = 1` e evento com `dados: { antes, depois }`, **só com os campos que
  mudaram** — `{ antes: { processoParadoDias: 10 }, depois: { processoParadoDias: 14 } }`.
- O formato entra em `shared/auditoria/acoes.ts`. `clienteId` é nulo: a regra não é de cliente.

Rotas internas: `GET /regras-operacionais` e `PUT /regras-operacionais`, com
`REGRA_FORA_DO_INTERVALO: 422`, `REGRAS_SEM_MUDANCA: 422` e `REGRAS_ALTERADAS_POR_OUTRO: 409`.

**O que já está em andamento.** O aviso da tela vale por construção para os três prazos: são
limiares de detecção, lidos a cada rodada. Um processo já sinalizado continua sinalizado (o sinal é
por episódio, spec das rotinas); o prazo novo vale para a próxima detecção.

## Tela `G05` no Hub

`packages/site/app/dwhub/(protegido)/regras/page.tsx`, com story e `parameters.fidelity = { pen:
'RbIGx' }`, no mesmo molde das telas A e C.

- Três blocos como no pen. Os três prazos editáveis são campo numérico com a unidade ao lado; os
  bloqueados mostram o valor e a legenda *"fixo por enquanto"*; interruptor bloqueado fica no
  estado vigente e não responde.
- **Salvar** desabilitado enquanto nada mudou e enquanto houver valor fora de 1–365 (a mensagem
  de campo diz o intervalo).
- Sucesso: o estado de sucesso da `G03`, e a tela passa a mostrar *"Alterado por <nome> em
  <data>"*.
- Conflito (409): recarrega os valores e diz *"<Nome> alterou as regras às <hora>. Confira e salve
  de novo."* O que a pessoa tinha digitado não é descartado silenciosamente: os campos que ela
  mudou ficam marcados com o valor que tentou salvar, para ela decidir.
- Só `ADMIN_GERAL` alcança; os outros papéis caem na `05` (sem permissão). Sem entrada no menu, como
  a Auditoria (A12) e a Equipe: o menu do pen tem só as seis áreas, e as telas de administração
  abrem por URL (`/dwhub/regras`) até o pen desenhar onde ficam.
- Régua de fidelidade: `bun fidelity --pen RbIGx`, e a tela entra no grupo `admin` do
  `fidelity.config.json`. A legenda "fixo por enquanto" é divergência declarada contra o pen, não
  achado.

## Testes

1. **Entidade:** intervalo (0, 1, 365, 366); só os campos mudados saem na lista; lista vazia não
   muda nada.
2. **`EditarRegrasOperacionais`:** grava e audita com `antes`/`depois` só dos campos mudados; sem
   mudança dá `REGRAS_SEM_MUDANCA` e não grava nem audita; `atualizadaEm` defasada dá `REGRAS_ALTERADAS_POR_OUTRO`; primeiro
   Salvar (sem linha, `atualizadaEm` nula) cria a linha; corretor, correspondente e admin de
   imóveis recebem `NAO_AUTORIZADO`.
3. **`VerRegrasOperacionais`:** sem linha devolve os padrões do pen e `atualizadaPor` nulo; `fixos`
   e `distribuicao` trazem os valores das constantes em uso.
4. **Rotinas:** continuam lendo os prazos — o teste existente que prova "prazo lido de
   `regra_operacional`" passa sem mudança de comportamento, só de import.
5. **Lead sem contato:** A02 e B01 leem o prazo pela mesma função (`prazosVigentes`); o teste da
   A02 prova que, com 5 dias salvos, o lead parado há 3 não conta como parado.
6. **Constraints:** o `CHECK` recusa 0 e 366 nas três colunas.
7. **Rotas:** `GET` e `PUT` existem e exigem sessão (401), como os testes de rota dos
   outros módulos; 409, 422 e `NAO_AUTORIZADO` são provados nos testes de usecase.

## Fora de escopo

- **Lead sem contato e exigência como alerta** — decisão desta spec; se vierem, é task que passa
  pela `G04` e pelo `G02`.
- **Destravar os 30 dias** — pede decidir se o prazo é fotografado no encerramento da negociação.
- **Destravar os 10 MB** — pede levar o valor ao bucket e ao Zod juntos.
- **Os quatro interruptores de distribuição** — cada um é uma política que ainda não existe como
  escolha; o primeiro a virar regra entra como coluna nova.
- **Meta de tempo de análise** (o "meta: 15 dias" da C06) — **não vem para cá, e não é
  esquecimento.** Saiu do desenho na entrevista de 23/09 (`docs/fluxo-do-correspondente-2026-09-23.md`,
  item 15; task `86e3cn6vn`), junto com "receber fora do horário". O único interruptor que
  sobrevive na C06 — avisar por e-mail a cada processo novo — é notificação, não regra
  operacional.

### O que a entrevista de 23/09 confirma aqui

Relido o documento da entrevista depois da implementação, nada muda na G05:

- **"Trocar correspondente" não existe** (item 13): só o `RedistribuirProcessos`, do
  administrador. Confirma o interruptor desligado, contra o pen.
- **A atribuição muda de gatilho** (itens 2 e 3) — de "negociação abriu" para "corretor sinalizou
  que a leva está completa" —, mas continua automática e por menor carga. "Correspondente
  automático" segue verdadeiro.
- **"Exigência" vira "inconformidade"** (itens 11 e 12, task `86e3de9g5`). O prazo de exigência
  já está bloqueado e sem regra por trás; o rótulo acompanha o pen até essa task trocar o
  vocabulário.
