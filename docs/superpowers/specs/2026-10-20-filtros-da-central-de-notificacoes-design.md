# G02 · Filtros da central de notificações

Decisões de 20/10/2026, na conversa que montou esta spec. Continua a
`2026-10-09-task-23-central-de-notificacoes-design.md`, que deixou os agrupamentos de fora (decisão 6).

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
   - **Quem age**: "Todos" ou um dos papéis da tabela abaixo.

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

   As contagens de um seletor **não levam em conta os outros dois**, como as abas não levam em conta o
   filtro. É a regra de sempre da G02 ("a contagem ignora o filtro"), e evita recalcular uma matriz.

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

## Ordem de deploy

A API sobe antes: os dois campos são aditivos e o site antigo ignora os dois. O site novo também aguenta a API
antiga. Sem `naoLidasPorTipo`, as opções saem sem número. Com a API antiga, o `POST /notificacoes/lidas` com
`tipos` cai no `z.object({})`, que **descarta** a chave e marcaria todas: por isso o site só manda `tipos`
quando a leitura trouxe `naoLidasPorTipo`, que é o sinal de que a API já é a nova. Sem migration, então nada de
`scripts/release/manual.ts`.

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
