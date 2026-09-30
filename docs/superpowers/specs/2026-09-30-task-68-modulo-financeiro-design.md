# Task 68 · API · Módulo financeiro e papel `FINANCEIRO`

Da supertask da reunião de 29/09 (noite), frente G, decisão 10
(`2026-09-29-supertask-reuniao-gerente-design.md`): "Financeiro é um módulo novo
(`packages/api/src/financeiro`), com um registro por negociação que chegou a `CONFORME`:
`AGUARDANDO_PREFEITURA` → `PREFEITURA_PAGOU` → `NOTA_EMITIDA` (número, data, valor, PDF) →
`PAGAMENTO_EFETUADO` (data, valor, forma) → `ENCERRADO`. O cliente não vê nada disso; Gerente, corretor e
correspondente veem; registra o Gerente. O papel `FINANCEIRO` entra no enum, na matriz de permissões e
na auditoria já, mas não aparece no convite ainda." Migration `0053_financeiro`. Só API, mais o que o
site precisa para não quebrar com o papel novo; as telas são da task 69.

Marcado **(Claude)** é decisão tomada sem o Gabriel; quem pegar a 69 pode reabrir, com o motivo.

## Como é hoje

- `Papel` (`shared/auth/Papel.ts`) tem `CLIENTE`, `CORRETOR`, `CORRESPONDENTE`, `GERENTE`;
  `PAPEIS_INTERNOS` são os três do Hub, e servem ao mesmo tempo de "quem opera o Hub" (perfil, equipe,
  alertas, auditoria) e de "o que o convite oferece" (`ConvidarUsuario`, `EditarPermissoes`).
- Os alcances (`escopoDe`, `escopoDeNegociacoes`, `AcessoAoDocumento.alcanca`) são `switch` sem
  `default`: papel novo quebra a compilação ali, de propósito.
- O processo encerra em `CONFORME` (`RegistrarRetorno`) e nada acontece depois dele no sistema.

## O que muda

### 1. O papel `FINANCEIRO`

- `Papel.FINANCEIRO = 'FINANCEIRO'`, em `PAPEIS_INTERNOS` (logo em `PAPEIS_INTERNOS_NO_BANCO`): entra
  no Hub (`verifyToken`, `buscarPerfilNoBanco`), lê o próprio perfil (`GET /equipe/me`), os alertas, e
  aparece na equipe da A11 (aba "Todos", com Permissões e Desativar, como o Gerente).
- **Fora do convite e da troca de papel** (decisão 10). Lista nova `PAPEIS_CONVIDAVEIS` (os três de
  antes) no `input` de `ConvidarUsuario` e de `EditarPermissoes`: convidar ou trocar alguém para
  `FINANCEIRO` é 400; trocar um `FINANCEIRO` para outro papel vale. **(Claude)** A troca de papel
  também fica de fora porque o Hub a oferece com a mesma lista do convite (`PAPEL_LEGIVEL`). Enquanto
  isso, quem precisar do papel ganha-o à mão no banco (`update usuario set papel = 'FINANCEIRO'`; o
  trigger da 0037 leva ao `app_metadata`).
- **A matriz.** O financeiro não tem carteira, negociação, documento nem busca: `escopoDe` → `NENHUM`,
  `escopoDeNegociacoes` → `NENHUMA`, documento → `FORA_DE_ESCOPO`, e nenhum usecase fora dos de
  equipe/alertas e do módulo novo o lista em `papeis` (todos os 147 declaram a lista explícita; nenhum
  deixa "qualquer autenticado"). **(Claude)** A tela dele (task 69) lê pelo módulo financeiro, não
  pela carteira.
- **O estoque.** As leituras do estoque são `publico` (aceitam o token do app), então o financeiro
  entra nelas, mas vê como o app: só o empreendimento publicado e, dele, só a unidade disponível
  (`vistoPeloApp`; review da #184). O oculto e o indisponível ficam para a equipe que vende.
- **A equipe (A11).** "Todos" é a contagem da lista sem filtro (todo usuário, de qualquer papel, mais
  os convites pendentes), e não a soma das abas: o `FINANCEIRO` não tem aba e conta ali (review da
  #184).
- **A auditoria.** O `autor_papel` já é texto livre; o filtro de perfil da A12 aceita `FINANCEIRO`
  (vem de `PAPEIS_INTERNOS`), e a A12 ganha a categoria **Financeiro** (entidade `financeiro`).
- **O Auth.** Nada a mudar: o `app_metadata.papel` é copiado de `usuario.papel` pelo trigger da 0037,
  e `papelVigente` aceita todo valor do enum. As listas de transição da task 59 (`GERENTE_NO_BANCO`,
  `PAPEIS_INTERNOS_NO_BANCO`) seguem certas: o `FINANCEIRO` não tem nome antigo.

### 2. O módulo `financeiro`

Espelha `jornada`/`anotacao`: `entities/`, `enums/`, `errors/`, `objects/`, `repositories/`
(abstrato + Mock + Drizzle), `usecases/`, `handlers/internal.ts`, `registry.ts`.

- **`Financeiro`** (entidade): nasce `AGUARDANDO_PREFEITURA` e anda uma etapa por vez, sem voltar nem
  pular (`TRANSICAO_DE_FINANCEIRO_INVALIDA`, 409). Cada etapa registra uma vez:
  - prefeitura: `pagoEm`;
  - nota: `numero` (aparado, até 60), `emitidaEm`, `valor`;
  - pagamento: `pagoEm`, `valor`, `forma` (`PIX`, `TRANSFERENCIA`, `BOLETO`, `CHEQUE` **(Claude)**);
  - encerramento: `encerradoEm` (o instante).
  Datas são de negócio (`aaaa-mm-dd`, `date`): existem no calendário, não estão no futuro no fuso de
  João Pessoa (-03:00) e não são antes de 2000 (o "0026" do `revisar-pr`, #129). Valores são reais
  positivos com até duas casas, até 10 dígitos inteiros (`numeric(12, 2)`); saem com duas casas.
  Fora disso, `FINANCEIRO_INVALIDO` (400). **(Claude)** O registro errado não se sobrescreve: corrigir
  uma etapa é outra ação, fora daqui.
- **Um por negociação**, aberto pelo `RegistrarRetorno` de conformidade, na mesma transação do processo
  (o processo já está travado ali). Se a negociação já tem um, fica o que existe. O evento
  `registrar_retorno` ganha `financeiroId` quando abriu.
- **Rotas** (pela negociação, que é de onde as telas partem):

  | Rota | Usecase | Quem |
  |---|---|---|
  | `GET /negociacoes/:id/financeiro` | `ObterFinanceiro` | Gerente, financeiro, corretor e correspondente da negociação |
  | `POST …/financeiro/prefeitura` `{ pagoEm }` | `RegistrarPagamentoDaPrefeitura` | Gerente, financeiro |
  | `POST …/financeiro/nota` `{ numero, emitidaEm, valor }` | `RegistrarNotaEmitida` | Gerente, financeiro |
  | `POST …/financeiro/pagamento` `{ pagoEm, valor, forma }` | `RegistrarPagamento` | Gerente, financeiro |
  | `POST …/financeiro/encerramento` | `EncerrarFinanceiro` | Gerente, financeiro |

  Todas respondem o registro inteiro (`etapa`, `prefeituraPagouEm`, `nota`, `pagamento`, `abertoEm`,
  `atualizadoEm`, `encerradoEm`). Fora do alcance, sem negociação ou sem financeiro: 404
  `FINANCEIRO_NAO_ENCONTRADO` (não 403, para não confirmar a negociação). O cliente: 403.
- **(Claude)** "Registra o Gerente" e o financeiro: o papel existe para isso. Corretor e
  correspondente só leem.
- **Concorrência.** Quem registra trava a negociação e depois o financeiro; o segundo clique espera e
  recebe 409. Sem deadlock com o financiamento: o `CancelarNegociacao` trava o processo e depois a
  negociação, e o `RegistrarRetorno` trava o processo e depois insere o financeiro (a FK toma KEY
  SHARE na negociação), os dois na ordem processo → negociação. Os usecases do financeiro travam
  negociação → financeiro e nunca o processo, e o cancelamento não toca o financeiro: nenhum ciclo.
- **Negociação cancelada depois da conformidade**: o financeiro se lê, mas não anda (409
  `NEGOCIACAO_ENCERRADA`). **(Claude)** Com o imóvel entregue, anda: o pagamento costuma vir depois.
- **Auditoria** (entidade `financeiro`, no `cliente_id` da negociação): `registrar_pagamento_da_prefeitura`
  `{ etapa }`, `registrar_nota_emitida` `{ etapa, valor }`, `registrar_pagamento`
  `{ etapa, valor, forma }`, `encerrar_financeiro` `{ etapa }`. O número da nota fica só na tabela.
  O site as lê com título, a etapa por nome ("Nota emitida"), o valor em reais e a forma ("por
  transferência").

### 3. O site

Só o que o papel novo e a auditoria pedem, sem tela nova:

- `papelLegivel` (e a cópia de `sem-permissao/mapaPapeis.ts`) diz "Financeiro", fora de
  `PAPEL_LEGIVEL`, que é a lista do convite; `ehPapelConhecido` o reconhece (a troca de papel na A12).
- `Perfil['papel']` aceita `FINANCEIRO`: a raiz do Hub cai na porta provisória; a busca global não o
  atende (a da API não o lista).
- A12: "Financeiro" no filtro de perfil e na categoria.

## Migration `0053_financeiro`

Tipos `etapa_financeiro` e `forma_de_pagamento`; tabela `financeiro` com FK para `negociacao` e
`processo_caixa`, índice único `financeiro_negociacao_unico` e quatro `CHECK`s que repetem a entidade
(cada etapa com o que registrou e nada do que não aconteceu, valores positivos, número aparado,
encerramento só no `ENCERRADO`); RLS ligada como as outras. No fim, o `INSERT` que abre o registro das
conformidades de antes: uma linha por negociação **não cancelada** com processo `CONFORME` (o mais
recente), `AGUARDANDO_PREFEITURA`, datada do `encerrado_em` do processo; `ON CONFLICT DO NOTHING`.

Contagem em `drizzle.__drizzle_migrations` depois do lote: 54. O número 0053 foi reservado; as 0050–0052
são de tarefas paralelas.

## Transição

- **API do lote sem a 0053**: registrar conformidade dá 500 (a tabela não existe). Vai no lote, antes
  da API subir (`docs/migrations-pendentes.md`).
- **Site novo com a API de antes**: "Financeiro" no filtro de perfil ou de categoria da A12 dá 400 até
  o Render subir; os outros filtros seguem. Aceito: minutos, e só nessa opção.
- **API nova com o site de antes**: nada muda para quem usa; o `FINANCEIRO` só existe à mão.

## Para as tasks seguintes (desenho, não código)

- **69 · Etapas depois da conformidade (API + Hub).** As telas: o painel "Financeiro" na B08 do
  corretor, na C02 do correspondente e no detalhe do Gerente, com os quatro botões para quem registra;
  a fila de quem registra (`GET /financeiros?etapa=`, Gerente e financeiro, com cliente e unidade, uma
  leitura do `hub`) e a raiz do Hub para o `FINANCEIRO` (hoje a porta provisória). O PDF da nota:
  coluna `nota_pdf_chave` e o envio pelo Storage, como o PDF da simulação — a 69 tem migration. Quando
  houver tela, o `FINANCEIRO` entra em `PAPEIS_CONVIDAVEIS` e em `PAPEL_LEGIVEL` (uma linha cada).
  Corrigir uma etapa registrada errada, se o Gabriel pedir, é ação nova com motivo e evento.
  - A fila `GET /financeiros?etapa=` deixa de fora a negociação cancelada: cancelada depois da
    conformidade, ela guarda um financeiro em `AGUARDANDO_PREFEITURA` que não anda (409
    `NEGOCIACAO_ENCERRADA`), e na fila seria um item sem ação. A entregue fica: ela anda.
  - O histórico da negociação (aba da B08) já traz os eventos do financeiro: o recorte de
    `DrizzleLeiturasDasAbas.historico` inclui o `financeiro` da negociação (review da #184,
    `AbasDaNegociacao.test.ts`). O painel da 69 não precisa de leitura própria de eventos.
- **70 · VGV e comissão.** O VGV é da negociação (congelado no contrato), não do financeiro; a comissão
  é VGV × percentual da `regra_operacional`. O valor da nota pode vir preenchido com a comissão na
  tela, mas a entidade não os amarra: a nota é o que a prefeitura emitiu.
- **73 · Metas.** "Venda" é contrato assinado no mês, independente do financeiro. Se o painel quiser
  "recebido", lê `financeiro.pagamento_em`/`pagamento_valor`.

## Fica de fora

- Telas, fila, PDF da nota, notificações e o `FINANCEIRO` no convite: task 69.
- Correção de etapa já registrada.
- O pen não desenha nada disto ainda.

## Pronto quando

- `Financeiro.test.ts` cobre o caminho, a ordem, as recusas (data, valor, número, forma), o fuso e o
  `restore`; `FinanceiroRepository.test.ts`, o Drizzle e o Mock iguais, o índice único e os `CHECK`s;
  `migracaoFinanceiro.test.ts`, o `INSERT` da 0053 (conforme, cancelada, dois processos, reexecução);
- `FinanceiroUsecases.test.ts` cobre a matriz (quem lê, quem registra, 404 fora do alcance), a ordem,
  a cancelada, o imóvel entregue e dois cliques ao mesmo tempo; `Financeiro.http.test.ts`, os códigos
  das rotas; `FinanciamentoUsecases.test.ts`, a abertura na conformidade;
- os alcances, o convite, a troca de papel, o perfil e a A12 cobrem o `FINANCEIRO`; no site,
  `papeis.test.ts` e `leituraDaAuditoria.test.ts`;
- a bateria da API fica nas 27 falhas conhecidas; `tsc` e testes do site passam.
