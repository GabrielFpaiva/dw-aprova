# Task 23 · G02, a central de notificações e o sino da navbar

ClickUp `86e3dbq6d`. Decisões do Cauet em 09/10/2026, na conversa que montou esta spec.

## Por que

A API da central existe desde a spec `2026-09-21-notificacoes-design.md` (cinco rotas em
`packages/api/src/notificacao/handlers/internal.ts`), mas nenhuma tela a mostra. O sino saiu da navbar na
#134 (29/09) até a tela existir, e o `semCentralDeNotificacoes.test.tsx` trava qualquer texto que prometa a
central.

## O que a descrição da task tinha de velho

- São 16 tipos de notificação, não 7.
- Não há mais admin: os papéis internos são Corretor, Correspondente, Gerente e Financeiro. O "aviso para
  todos os admins" é `responsavelOuGerentes()`, que grava **uma linha por Gerente**.
- O sino não existe mais (`Navbar.tsx:79` hoje é outra coisa). A navbar é desenhada uma vez, no
  `QuadroDoHub`, e renasce a cada rota; não há "28 telas" para passar contagem.

## Decisões

1. **A navbar busca a contagem sozinha.** `GET /notificacoes?naoLidas=true&limite=1`, só pela `contagem`.
   É leitura viva (`LEITURAS_VIVAS`): relê ao abrir a tela, ao voltar o foco e no intervalo, e para com a aba
   escondida. Toda escrita já invalida o cache inteiro, então marcar como lida apaga o marcador na hora.
2. **Intervalo por papel.** Corretor a cada **5 s**, como a B02: o `LEAD_ENVIADO` dá 5 minutos para aceitar
   e 30 s comeriam 10% do prazo. Os outros papéis a cada **30 s**, o intervalo padrão das leituras vivas.
   Carga: três consultas indexadas por leitura, sem transação, sem auditoria, sem e-mail; a B02 já faz o mesmo
   a cada 5 s para todo corretor com ela aberta.
3. **Clicar no item marca como lida e leva à tela de origem.** Cada item não lido tem também "Marcar como
   lida", que não sai da página, e o topo tem "Marcar todas como lidas".
4. **Aceitar o lead pela notificação** = o clique leva a `/dwhub/leads`, onde o primeiro bloco é o envio com
   o "Aceitar". Aceitar dentro da central ficou de fora: a notificação guarda o id do lead e o aceite pede o
   id do envio, e a central repetiria a lógica de prazo e de recusa que a B02 já tem.
5. **Aviso para vários Gerentes:** nada na tela. Cada um tem a própria linha e marca só a sua.
6. **Abas "Não lidas" (padrão) e "Todas"**, com a contagem de cada uma. Os agrupamentos por assunto da spec
   de 21/09 foram pensados com 7 tipos; hoje cada papel recebe poucos, e o `porTipo` da API é o total, não
   as não lidas.
7. **Sem pen por enquanto.** A G02 não está desenhada (a task 36 manda desenhá-la) e o Gabriel mexe no
   `.pen` pela 36. A tela usa os componentes do catálogo; fica registrado na 36 que a G02 precisa de nó.
8. **O sino fica à vista no celular**, ao lado do botão da gaveta; no desktop, entre a busca e a ação, onde o
   pen o desenha (`b001Qn`, frame `D6DlQD`).
9. **"Ver mais" de 50 em 50**, até o máximo de 200 que a API aceita por leitura.

## Para onde cada notificação leva

A função `destinoDaNotificacao(item, papel)` (`lib/hub/notificacoes.ts`) é a cópia do site do
`caminhoNoHub` da API (site e API sobem separados), mais completa: aponta tela que existe em vez de cair em
`/dwhub`. Sem destino para o papel, o item não é link e só oferece "Marcar como lida".

| Entidade | Corretor | Gerente | Correspondente | Financeiro |
|---|---|---|---|---|
| `negociacao` | negociação | negociação | — | — |
| `cliente` | cliente (pendência: documentos do cliente) | cliente | — | — |
| `processo_caixa` | cliente, pelo `clienteId` | cliente, pelo `clienteId` | processo | — |
| `documento` | documentos do cliente | — | documento | — |
| `lead` | `/dwhub/leads` | `/dwhub/leads` | — | — |
| `follow_up` | `/dwhub/follow-ups` | `/dwhub/follow-ups` | — | — |
| `interesse` | `/dwhub/interesses` | cliente, pelo `clienteId` | — | — |
| `solicitacao` | — | `/dwhub` (decide na visão geral) | — | — |
| `pedido_titular` | — | pedido do titular | — | — |
| `financeiro` | — | `/dwhub/financeiro` | — | `/dwhub/financeiro` |
| `jornada` e outras | cliente, pelo `clienteId` | cliente, pelo `clienteId` | — | — |

O teste cruza cada destino com a árvore de `app/dwhub` e com o `ExigePapel` da página, como o
`email.test.ts` da API faz com o `caminhoNoHub`.

## O que muda

- `app/dwhub/(protegido)/notificacoes/page.tsx`, para os quatro papéis internos.
- `components/hub/notificacoes/Notificacoes.tsx` (apresentação, com story) e
  `components/hub/notificacoes/conectadas/NotificacoesConectada.tsx`.
- `components/hub/SinoDeNotificacoes.tsx`, dentro da `Navbar`. Fora do layout do Hub (stories), sem papel, o
  sino não lê nada e não aparece, como a busca global.
- `lib/hub/api.ts`: `/notificacoes` entra nas leituras vivas, e a leitura aceita um intervalo próprio.
- `semCentralDeNotificacoes.test.tsx` sai. No `email.test.ts` da API, a linha que afirmava que
  `/dwhub/notificacoes` não existe passa a usar uma rota inventada. **Os e-mails continuam sem apontar para a
  central**: mudar isso é outra task.

## Fora de escopo

G04 (preferências), notificação em tempo real, aceitar o lead dentro da central, desenho no pen, e o link
dos e-mails para a central.
