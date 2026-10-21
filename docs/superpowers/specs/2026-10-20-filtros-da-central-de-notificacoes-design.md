# G02 · Filtros da central de notificações

Decisões de 20/10/2026, na conversa que montou esta spec. Continua a
`2026-10-09-task-23-central-de-notificacoes-design.md`, que deixou os agrupamentos de fora (decisão 6).

- **Papéis:** os quatro internos leem a G02 (`PAPEIS_INTERNOS`); quem ganha com o filtro é o Gerente, que recebe a
  sobra dos outros (`responsavelOuGerentes`). Cliente não tem central.
- **Telas:** G02 (`/dwhub/notificacoes`, `components/hub/notificacoes/`), sem nó no pen e sem grupo de régua; o
  `Seletor` do catálogo (`components/hub/Seletor.tsx`), compartilhado com as listas das tasks 20 e 46.
- **Módulos:** `packages/api/src/notificacao` (listar e marcar todas). Sem máquina de estados.
- **Fora do lugar óbvio:** a auditoria do `marcar_todas_como_lidas` ganha `tipos` nos `dados`; nada de e-mail, regra
  de notificação, app, LGPD, migration ou flag.
- **Repos e contratos:** um repo; dois contratos API → site que mudam: `GET /notificacoes` ganha
  `contagem.naoLidasPorTipo` (o site tolera a falta) e `POST /notificacoes/lidas` ganha `tipos` (a API de antes
  descarta; o site só manda com o sinal de presença, que é o `naoLidasPorTipo` na leitura — contexto §7).

## Por que

A central (G02) mostra a caixa inteira numa lista só, com as abas "Não lidas" e "Todas". O Gerente recebe
avisos que são trabalho de outros papéis: `responsavelOuGerentes()` passa a ele o "Documento para revisar"
quando o correspondente falta ou está inativo, a "Pendência do correspondente" quando o corretor está inativo,
o "Processo parado" da rotina, e assim por diante. Na lista, "o corretor precisa corrigir tal documento" e
"o correspondente precisa verificar tal arquivo" aparecem misturados, e não há como separar.

A task 23 adiou os agrupamentos porque cada papel recebia poucos tipos e o `porTipo` da API é o total, não as
não lidas. Hoje são 17 tipos, e o segundo motivo se resolve com um campo aditivo (decisão 5).

## Decisões

1. **Três seletores acima da lista**, na variante `chip` do `Seletor` (a do filtro da A12, `VyoRs`):
   - **Assunto**: "Todos os assuntos" ou um dos cinco grupos da tabela abaixo.
   - **Tipo**: só aparece com um assunto escolhido, e lista os tipos desse assunto. "Todos os tipos" é o padrão.
   - **Quem age**: "Todos os responsáveis" ou um dos papéis da tabela abaixo.

   Cada seletor mostra só as opções com pelo menos uma notificação na aba aberta, e **some quando sobraria uma
   opção só**. Para o corretor e o correspondente, todo aviso é ação deles mesmos, então o "Quem age" na prática
   é do Gerente.

2. **Assunto e quem age vêm do tipo, no site.** A API não cria categoria (spec de 21/09: "o front soma
   `porTipo`"). As duas tabelas ficam em `lib/hub/notificacoes.ts`, e um teste cruza com o enum da API (como o
   `alertas.test.ts` faz com a G04): tipo novo sem assunto ou sem "quem age" quebra o teste, e não some do
   filtro em silêncio.

   | Assunto | Tipos |
   |---|---|
   | Documentos | `DOCUMENTO_PARA_REVISAR`, `PENDENCIA_DO_CORRESPONDENTE`, `FORMULARIO_LIBERADO` |
   | Financiamento | `RETORNO_DA_CAIXA`, `PROCESSO_PARADO`, `PROCESSO_ATRIBUIDO`, `SIMULACAO_PRONTA`, `CONSULTA_DE_CREDITO` |
   | Clientes e leads | `LEAD_ENVIADO`, `INTERESSE_NOVO`, `CLIENTE_SEM_CONTATO`, `FOLLOW_UP` |
   | Negociações | `DESISTENCIA_AVISADA`, `NEGOCIACAO_CANCELADA` |
   | Equipe e conformidade | `SOLICITACAO_ADMINISTRATIVA`, `CARTEIRA_RECEBIDA`, `AVISO_LGPD` |

   | Quem age | Tipos |
   |---|---|
   | Correspondente | `DOCUMENTO_PARA_REVISAR` (verificar o arquivo), `PROCESSO_ATRIBUIDO`, `PROCESSO_PARADO` |
   | Corretor | `PENDENCIA_DO_CORRESPONDENTE` (corrigir), `FORMULARIO_LIBERADO`, `RETORNO_DA_CAIXA`, `SIMULACAO_PRONTA`, `CONSULTA_DE_CREDITO`, `LEAD_ENVIADO`, `INTERESSE_NOVO`, `CLIENTE_SEM_CONTATO`, `FOLLOW_UP`, `CARTEIRA_RECEBIDA` |
   | Gerente | `SOLICITACAO_ADMINISTRATIVA`, `DESISTENCIA_AVISADA` |
   | Só aviso | `NEGOCIACAO_CANCELADA`, `AVISO_LGPD` |

   **Depende do papel de quem lê:** `quemAge(tipo, papel)`. Para o corretor, o correspondente e o financeiro, o
   aviso é ação de quem lê, salvo os da linha "Só aviso". O `DESISTENCIA_AVISADA` que chega ao corretor é o
   "Venda mantida" (task 35, `alertaDo`), e por isso é "Só aviso". Para o Gerente, vale a tabela: é o papel a
   quem o aviso se destina quando ninguém falta.

   O `RETORNO_DA_CAIXA` que chega ao Gerente como quem registra o financeiro (task 69) fica com "Corretor",
   porque o tipo é o mesmo do aviso de conformidade. É um caso aceito: o filtro trabalha por tipo, e separar
   esse caso pediria um tipo novo no banco.

3. **O filtro vira `?tipos=` na API, que já aceita.** Assunto, tipo e quem age se reduzem cada um a um conjunto
   de tipos, e a tela manda a **interseção**. Não há filtro novo na API.

   ⚠️ **Interseção vazia não chama a API.** `tipos=` vazio passa pelo `filter(Boolean)` como `[]` e o repositório
   lê `tipos?.length` como "sem filtro": devolveria a caixa inteira. Com a interseção vazia, a tela mostra o
   vazio do filtro sem ler nada. A decisão 1 já evita a maioria desses casos, mas uma combinação como
   "Documentos" + "Gerente" ainda chega lá: o assunto e o quem age são escolhidos um de cada vez, e as opções
   de um não se recalculam pelo outro (decisão 5).

4. **Os filtros moram na URL**, pelo `useFiltrosNaUrl`, como nas outras dez listas: `?aba=todas&assunto=documentos&tipo=DOCUMENTO_PARA_REVISAR&quem=CORRESPONDENTE`.
   A aba sai do `useState` e vai junto. O padrão continua "Não lidas", sem filtro, e a URL do sino
   (`/dwhub/notificacoes`) não muda. A página passa a embrulhar a tela em `<Suspense>` (o hook usa
   `useSearchParams`). Trocar a aba ou um filtro volta o "Ver mais" para 50. Trocar o assunto limpa o tipo.
   Valor desconhecido na URL vale como "todos".

5. **Contagem das opções = a da aba aberta.** As não lidas em "Não lidas" e o total em "Todas". A API ganha
   `contagem.naoLidasPorTipo`, **aditivo**: o `contar` do repositório já calcula `naoLidas` por tipo no
   `groupBy` e hoje joga fora. O `porTipo` continua igual, porque os e2e
   `central-de-notificacoes.spec.ts` e `navbar-a-1024.spec.ts` o leem. Sem migration.

   As contagens das opções de um seletor **não levam em conta os outros dois**: são o tamanho de cada opção na aba,
   e evitam recalcular uma matriz.

   **As abas, com filtro, contam o filtro** ("Não lidas 1 · Todas 3" quando a lista do filtro tem isso). A regra da
   G02 até aqui era "a contagem ignora o filtro", mas com três seletores ela poria "Não lidas 5" sobre uma lista de
   uma linha: é o item "Contagem que não é a da lista" da lista de revisão (§2, #149, #184). As duas contas saem do
   `porTipo` e do `naoLidasPorTipo` somados nos tipos do filtro. Com a API de antes (sem `naoLidasPorTipo`), a aba
   "Não lidas" fica com o número de antes. *Decidido por: a orquestradora, pela lista de revisão (20/10), na passada
   da `ts-especificar` sobre esta spec.*

6. **"Marcar todas como lidas" segue o filtro.** Com algum filtro ativo, o botão vira "Marcar estas como
   lidas" e marca só os tipos da interseção. `POST /notificacoes/lidas` ganha `tipos` opcional (aditivo), e o
   evento de auditoria grava os tipos. ⚠️ Pela mesma razão da decisão 3, `tipos` presente e vazio é **erro de
   validação** (`.min(1)`), nunca "todas". O botão fica desabilitado quando as não lidas da interseção somam
   zero, e também com a interseção vazia.

7. **O vazio diz que foi o filtro** (o N3 das listas, task 20): "Nenhuma notificação não lida em
   "Documentos"." e "Nenhuma notificação em "Documentos" para o correspondente.". O caso entra no
   `FiltrosDasListas.test.tsx`.

8. **Sem pen.** A G02 ainda não tem nó (task 36). Os seletores são componentes do catálogo, e não há
   `bun fidelity` para esta tela.

9. **Sem "Marcar como lida" em cada linha.** A linha da notificação deixa de ter o "Marcar como lida" ao lado. Fica
   só o botão do cabeçalho ("Marcar todas como lidas", ou "Marcar estas como lidas" com filtro). O clique no aviso
   continua marcando como lido no caminho para a tela de origem (decisão 3 da task 23, `PATCH /notificacoes/:id/lida`,
   que fica). O aviso **sem tela de destino** para o papel (o `AVISO_LGPD` do correspondente, por exemplo) não
   leva a lugar nenhum: **o clique nele só marca como lido** e relê, e o leitor de tela ouve "marcar como lida" no nome
   do botão. Já lido e sem destino, a linha não é clicável. A linha fica com mais largura para o título, o que também
   alivia a lista no celular. *Decidido na sessão de trabalho de 20/10/2026, a pedido de quem conduzia a tarefa (não vem da fonte da verdade).
   **CONTESTÁVEL PELO P.O.***

## Checklist aplicada

Da lista de revisão do repo (`.claude/skills/revisar-pr/SKILL.md`), item a item, com o sítio:

- C-1 · `lib/hub/notificacoes.ts` `caminhoDaCentral` + a conectada: a interseção vazia nunca manda `tipos=` vazio;
  a lista fica vazia sem ler com `tipos` · decisão 3
- C-2 · API `MarcarTodasComoLidas` e `DrizzleNotificacaoRepository.marcarTodasLidas`: `tipos: []` é erro de
  validação, e o repositório com `[]` não marca nada · decisão 6
- C-3 · API `MarcarTodasComoLidas` com `tipos`: marca só esses tipos e só os de quem pede; a auditoria grava os
  tipos · lista §7 (auditoria)
- C-4 · API `ListarNotificacoes`: `naoLidasPorTipo` conta só as não lidas de quem lê · lista §2, "Contagem que não é
  a da lista"
- C-5 · G02, abas: com filtro, contam o que a lista do filtro tem · lista §2, "Contagem que não é a da lista"
  (#149, #184)
- C-6 · G02, seletores: a opção escolhida que zera fica nas opções e no rótulo do gatilho · lista §4, "Opção
  escolhida que sai da lista de opções" (task 20)
- C-7 · G02, leitura: sem `naoLidasPorTipo` (API de antes) a tela não quebra e as opções da aba "Não lidas" saem
  sem número · lista §4, "Campo novo na resposta com o site à frente da API"
- C-8 · G02, "Marcar estas como lidas": sem `naoLidasPorTipo`, desligado (a API de antes descartaria `tipos` e
  marcaria todas) · lista §4, "Campo novo no pedido com o site à frente da API" (#174, #197)
- C-9 · G02, vazio: com filtro, diz qual filtro não achou nada · lista §4, "Filtro novo que muda o sentido do
  estado vazio" e "Texto de vazio que esquece o recorte de quem lê"
- C-10 · `lib/hub/notificacoes.ts`: todo tipo do enum da API tem assunto e "quem age" (o teste percorre o enum) ·
  lista §4, "Enum novo chega … nos rótulos de todas as telas"
- C-11 · G02, URL: valor desconhecido vale como "todos"; tipo fora do assunto, nenhum (senão iria à API e voltaria
  400) · lista §2, "Regra da URL mais frouxa que o schema"
- C-12 · `Seletor`: com `escolhido`, o foco ao abrir e o `aria-selected` vão pela id; sem `escolhido`, igual a hoje
  em toda tela que o usa · lista §6 (task 46)
- C-13 · G02 a 390 px: a barra quebra linha, sem rolagem lateral (`.dwhub-filtros` tem `flex-wrap`) · lista §9
- C-14 · G02, "Ver mais": com filtro, vale o que o filtro tem na aba · lista §2, "Contagem que não é a da lista"
- C-15 · testes da G02: o regex do botão ancorado no `data-variante` do botão do cabeçalho · lista §10
- C-16 · story `Filtrada` com dado fixo, sem `fidelity` (sem nó no pen), e com os números do filtro nas abas (C-5) ·
  lista §8
- C-17 · G02, "Marcar estas como lidas": desligado enquanto a leitura do recorte novo chega (`recarregando`), porque
  a lista à vista ainda é a do anterior · lista §3, "Lista velha à vista com ação ligada" (B10; pré-revisão de 20/10)
- C-18 · G02, linha da notificação: nenhuma linha oferece o "Marcar como lida" ao lado; o clique no aviso com
  destino marca no caminho (`PATCH`); o aviso sem destino e não lido é um botão cujo clique só marca como lido e
  relê (trava do `useAcao`, erro no `role="alert"` de hoje); lido e sem destino, não é clicável · decisão 9
- C-3 inclui o catálogo `DADOS_POR_ACAO` (`shared/auditoria/acoes.ts`), que o `gravar.ts` valida com `.strict()`
  (pré-revisão de 20/10, P1)

## Matriz de estados

| Ação | Momento | Comportamento |
|---|---|---|
| Escolher um filtro | ao abrir | a caixa de quem lê, só ela (o destinatário sai da sessão) |
| | durante a leitura | `manterAoTrocar`: a lista anterior esmaece, como na troca de aba de hoje, e o "Marcar estas" desliga (C-17) |
| | sucesso | a lista do filtro, as abas do filtro (C-5), o "Ver mais" do filtro (C-14) |
| | erro da leitura | igual a hoje: `EstadoDaTela` com o erro |
| "Marcar estas como lidas" | durante o envio | o botão em `carregando`; a trava do `useAcao` segura o segundo clique |
| | sucesso | relê antes de soltar a trava; na aba "Não lidas", a lista do filtro esvazia e mostra o vazio do filtro (C-9); o botão fica e desliga |
| | recusa (400) | não acontece: os tipos vêm da tabela do site; se vier, o texto de hoje no `role="alert"` |
| | falha depois de gravar | igual a hoje: "Não foi possível marcar agora. Tente de novo." Repetir não duplica nada (marca só as não lidas) |
| | filtro trocado durante o envio | marca os tipos do clique; a releitura mostra o recorte novo |

## Ordem de deploy

A ordem é indiferente (Render e Vercel publicam a `main` juntos): os dois campos são aditivos e o site antigo ignora os
dois. O site novo também aguenta a API
antiga. Sem `naoLidasPorTipo`, as opções saem sem número. Com a API antiga, o `POST /notificacoes/lidas` com `tipos` cai no `z.object({})`, que **descarta** a chave e
marcaria todas: por isso, com filtro e sem `naoLidasPorTipo` na leitura (o sinal de que a API ainda é a antiga), o
"Marcar estas como lidas" fica **desligado**. Sem migration, então nada de `scripts/release/manual.ts`.

## Testes

- **API** (`NotificacaoUsecases.test.ts`): `naoLidasPorTipo` conta só as não lidas de quem lê; o
  `MarcarTodasComoLidas` com `tipos` marca só esses tipos e não toca nos outros nem nos de outra pessoa; `tipos`
  vazio é 400; sem `tipos`, continua marcando todas.
- **Site, regras** (`notificacoes.test.ts`): todo tipo do enum da API tem assunto e "quem age"; `quemAge` por
  papel (o "Venda mantida" do corretor, a fila do Gerente); a interseção; a interseção vazia não gera caminho
  de leitura; o caminho com `tipos=`; as opções somem com uma só.
- **Site, tela** (`Notificacoes.test.tsx`, `FiltrosDasListas.test.tsx`): o rótulo do que está escolhido, o
  seletor de tipo só com assunto, o vazio do filtro, e o botão "Marcar estas como lidas".
- **e2e** (`central-de-notificacoes.spec.ts`): o Gerente filtra por "Correspondente", vê só o documento para
  revisar e marca só ele.
