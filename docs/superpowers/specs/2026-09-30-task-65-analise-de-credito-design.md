# Task 65 · API + Hub · Análise de crédito como etapa do processo

Da supertask da reunião de 29/09 (noite), frente F, decisão 7 da ata
(`2026-09-29-supertask-reuniao-gerente-design.md`): "`EtapaProcesso.ANALISE_CREDITO` entre
`DOCUMENTOS_RECEBIDOS` e `SIMULACAO`. Registra Gerente ou correspondente; o corretor não. Resultados:
`APROVADO_30`, `APROVADO_25`, `RECUSADO`, `CONDICIONADO` (com a condição em texto). Aprovado segue para
`SIMULACAO`. Recusado e condicionado encerram o processo e agendam o follow-up **(Claude)**."
Migration `0052_analise_de_credito`. Depende da 59 (Gerente); a 58 tirou o Serasa do fluxo, e esta
análise não tem nada do bureau: é o resultado que o Gerente ou o correspondente trazem do banco.

## Como era

- O processo (`ProcessoCaixa`) nasce em `DOCUMENTOS_RECEBIDOS`, e a primeira simulação o leva a
  `SIMULACAO` (`registrarSimulacao`). Não havia onde registrar a análise de crédito.
- A C02 oferecia "Cadastrar nova simulação" já nos documentos recebidos, a C01 punha esses processos
  em "Simular", e o "Nova simulação" da navbar lia as abas "Documentos" e "Simulação" da A07.

## O que muda

### Domínio e banco

1. **Duas etapas novas em `EtapaProcesso`**: `ANALISE_CREDITO` (viva, entre os documentos e a
   simulação) e `CREDITO_NAO_APROVADO` (terminal, junto de `CONFORME` e `CANCELADO` em
   `ETAPAS_ENCERRADAS_PROCESSO`). Seguem a convenção da etapa: é a última coisa feita. Documentos
   recebidos esperam a análise; `ANALISE_CREDITO` é o crédito **aprovado**, esperando a simulação;
   `CREDITO_NAO_APROVADO` é o recusado ou condicionado.
2. **O resultado mora no processo**, em quatro colunas que andam juntas, nulas até o registro:
   `credito_resultado` (enum novo `resultado_analise_credito`), `credito_condicao` (só no
   condicionado), `credito_em`, `credito_por` (FK `usuario`). Uma análise por processo: não há
   reanálise (o segundo registro é `TRANSICAO_DE_PROCESSO_INVALIDA`).
3. **`ProcessoCaixa.registrarAnaliseDeCredito(resultado, condicao, por)`**: só em documentos
   recebidos. Aprovado leva a `ANALISE_CREDITO`; recusado e condicionado a `CREDITO_NAO_APROVADO`,
   com `encerrado_em`. A condição é aparada, de 2 a 500 caracteres contados em pontos de código
   (`CONDICAO_DO_CREDITO`, o mesmo número no `CHECK`, e o site tem um teste que lê a entidade); ela só
   existe no condicionado. Fora disso, `ANALISE_DE_CREDITO_INVALIDA` (422). O `avancar` genérico recusa
   ir às duas etapas da análise: só este método chega lá, com o resultado junto.
4. **A simulação espera o crédito aprovado**: `etapaAceitaSimulacao` passa a ser `ANALISE_CREDITO` e
   `SIMULACAO` (antes, `DOCUMENTOS_RECEBIDOS` e `SIMULACAO`). Vale para o correspondente e para o
   corretor (task 66), na B08, na C02, na C04 e no `RegistrarSimulacao`.
5. **Invariantes** (entidade e dois `CHECK`s, `processo_caixa_credito_check` e
   `processo_caixa_credito_etapa_check`): documentos recebidos sem crédito; `ANALISE_CREDITO` só com
   aprovado; `CREDITO_NAO_APROVADO` só com recusado ou condicionado; nas etapas seguintes, aprovado **ou
   nenhum** — o processo aberto antes da task passou dos documentos à simulação sem análise, e continua
   válido.

### API

- **`POST /processos-caixa/:id/analise-de-credito` (`RegistrarAnaliseDeCredito`)**, papéis `GERENTE` e
  `CORRESPONDENTE`, `{ resultado, condicao? }` → 200 `{ etapa }`. O corretor recebe 403. O alcance é o
  de `carregarProcessoDoCliente` (o correspondente da negociação; o Gerente, qualquer uma; fora disso
  404), com a negociação ativa (`NEGOCIACAO_ENCERRADA`, 409) e o processo lido com trava (`FOR UPDATE`).
  A negociação não muda de etapa.
- **Auditoria** `registrar_analise_de_credito` no `processo_caixa`, `dados: { etapa, resultado }`. **A
  condição não vai à auditoria**, pelo critério da observação do lead (#169) e da anotação (task 67):
  texto livre pode falar do cliente, e a auditoria é append-only. Ela mora no processo. Pela `etapa`,
  o evento entra na trilha que data as etapas da C02; na A12, "Análise de crédito registrada".
- **Aviso** (`regras.ts`): o corretor da negociação recebe "Crédito aprovado" / "Crédito recusado" /
  "Crédito condicionado", com o cliente e o desfecho (nunca a condição), e vai à negociação. O aprovado
  avisa também o correspondente, que simula a seguir (a derivação tira o autor, então o correspondente
  que registrou não se avisa). Tipo `CONSULTA_DE_CREDITO`, que sobrou sem uso desde a task 58 **(Claude)**:
  um tipo novo pediria `ADD VALUE` no enum e outra linha na G04. A G04 descreve o tipo como o resultado
  da análise (e o aprovado ao correspondente). **Quem desligou o aviso da consulta ao bureau deixa de
  receber também o resultado da análise**: é o mesmo tipo, e a preferência é por tipo.
- **Leituras**:
  - C02 (`GET /hub/correspondente/processos/:id`): `ANALISE_CREDITO` entra em `ETAPAS_DO_PROCESSO`,
    datada pelo `credito_em`; o não aprovado para a linha nela, como atual (como o inconforme na
    conformidade). O processo de antes da task mostra a etapa como não alcançada, sem data (como o
    contato pulado da jornada). `complemento.credito` traz resultado, condição, data e o nome de quem
    registrou. Ações: `REGISTRAR_ANALISE_DE_CREDITO` nos documentos recebidos, `CADASTRAR_SIMULACAO` no
    crédito aprovado, nada no não aprovado.
  - C01: a situação `ANALISAR_CREDITO` (documentos recebidos, ação "Abrir processo") e o indicador
    `esperamVoce.analisar`; o crédito aprovado vira "Simular".
  - A07: a aba "Simulação" junta `ANALISE_CREDITO` e `SIMULACAO` (as duas que aceitam simulação); as
    abas passam a ser listas de etapas. O "Nova simulação" da navbar lê só essa aba.
  - B08 e A06 (`financiamento`): `credito` no painel, e o processo `CREDITO_NAO_APROVADO` continua nele
    (como o `CONFORME`) para o corretor ler o resultado. A A06 do Gerente ganha `acoes`
    (`REGISTRAR_ANALISE_DE_CREDITO` com o processo nos documentos recebidos e a negociação ativa).
  - A05 e cabeçalhos da negociação: a situação nova `CREDITO_NAO_APROVADO` ("Crédito não aprovado").
    O crédito aprovado (`ANALISE_CREDITO`) é a situação "Simulação", como na aba da A07 (review da #185:
    caía em "Financiamento").
    Na jornada, o passo "Financiamento em andamento" diz "crédito aprovado" ou "crédito não aprovado".

### Hub

- **`DialogoDeAnaliseDeCredito`** (casca `Dialogo`, `CampoDeEscolha` com os quatro resultados e, só no
  condicionado, `AreaDeTexto` para a condição com o contador em pontos de código, sem `maxLength`
  nativo). O texto de cima diz o que o resultado escolhido faz com o processo. Salvando, a condição
  fica `readOnly` e o diálogo não fecha. `useAnaliseDeCredito` trava o duplo clique (`useAcao`), fecha
  só com a tela relida, e fecha também no erro terminal (`TRANSICAO_DE_PROCESSO_INVALIDA` — outra
  pessoa registrou antes —, `NEGOCIACAO_ENCERRADA`, `PROCESSO_NAO_ENCONTRADO`), com o erro sobre a tela.
- **C02** (correspondente): "Registrar análise de crédito" no "O que fazer agora", quando a API oferece
  a ação; a etapa "Análise de crédito" na linha, com "Aprovado · 30% do imóvel · Rodrigo Caldas" ou
  "Condicionado · \<condição\> · …" no detalhe.
- **D05, aba Financiamento** (Gerente): o mesmo diálogo, pelo botão no painel do financiamento, só com
  a ação na A06. É a única escrita da visão dele ali; o resto segue só leitura. Relê o cliente depois.
- **B08** (corretor): a linha "Análise de crédito" no painel do financiamento. Com o crédito não
  aprovado, a troca de unidade volta a aparecer (a API a aceita sem processo vivo, e uma unidade mais
  barata é a saída natural), e a sinalização "Documentação anexada" também, embaixo do resultado: é por
  ela que um processo novo nasce (review da #185 — o "sem processo" que a liberava nunca voltava).
- **B16** (corretor): o "Próximo passo" ganha o passo "Crédito não aprovado", com o resultado e a
  condição, e "Ver negociação", que leva às saídas acima. Antes caía no genérico "Com o correspondente
  · está cuidando do financiamento".
- **Cópia do titular (LGPD)**: a seção "Financiamento" traz a etapa por extenso ("com o crédito não
  aprovado", "cancelado") e a linha "Análise de crédito" com o resultado, a condição e a data. Quem
  registrou fica de fora, como o autor da simulação.
- Rótulos: `ETAPA_BANCARIA` ("Crédito aprovado", "Crédito não aprovado"), `SITUACAO_NEGOCIACAO`,
  `SITUACAO_NA_FILA` ("Analisar crédito"), título da A12, A16 (situação do titular). As leituras desses
  mapas nas telas passam por `etapaBancaria`, `situacaoDaNegociacao` e `situacaoNaFila`, que dão um selo
  neutro ao valor que o site não conhece (review da #185): daqui em diante, um valor novo da API não
  derruba a tela de antes. A C01 anterior a esta versão continua sem essa defesa — ver "Ordem de
  deploy".

## Decisões (Claude)

- **Encerra o processo, não a negociação.** A ata diz "encerram o processo". A negociação segue em
  `FINANCIAMENTO_EM_ANDAMENTO` com a unidade presa: cancelar, trocar de unidade ou abrir um processo
  novo é decisão do corretor com o cliente. Como depois de um cancelamento, um processo novo pode ser
  aberto na mesma negociação (o índice do processo vivo não conta o encerrado).
- **Uma etapa terminal para os dois desfechos**, com o resultado nas colunas, e não uma etapa por
  resultado: o que muda entre recusado e condicionado é o texto, não o fluxo.
- **O app não fala do crédito.** `SITUACAO_NO_APP` leva as duas etapas novas a `EM_ANDAMENTO`; sem
  simulação (o crédito vem antes dela), o app já lê `EM_ANDAMENTO`. Quem conversa sobre a recusa é o
  corretor.
- **Colunas no processo, e não tabela própria**: a transição e o resultado se gravam na mesma linha, na
  mesma trava, e as invariantes cabem em `CHECK`s da linha.

## Migration `0052_analise_de_credito`

Cria o tipo `resultado_analise_credito`, **recria** `etapa_processo_caixa` com as duas etapas novas
(como a 0039: a coluna vira texto, o tipo é recriado, a coluna volta), acrescenta as quatro colunas, a
FK, e refaz o índice do processo vivo e o `CHECK` do encerramento com `ANALISE_CREDITO` entre as vivas,
mais os dois `CHECK`s do crédito. Recriada, e não `ADD VALUE`, porque o `drizzle-kit migrate` roda tudo
numa transação, e o índice e o `CHECK` citam a etapa nova — valor de `ADD VALUE` não pode ser usado na
mesma transação. Nenhum dado muda. O `when` do journal é o fixado pela integração (1790746550000).

**Ordem de aplicação.** O lote das migrations pendentes (as da 0050 em diante) vai numa rodada só do `drizzle-kit migrate`, na ordem. O
migrator aplica o que tem `when` maior que o da última migration registrada no banco: se a 0053 for
aplicada antes da 0052, a 0052 fica para trás e nunca roda. Pelo mesmo motivo, o `when` da 0052 tem de
ficar entre o da 0051 e o da 0053 — quem mexer no journal no rebase confere a ordem crescente.

**Ordem de deploy.** A API nova lê e grava as colunas: a migration vai **antes** de a API do lote subir
(com o lote, `docs/migrations-pendentes.md`). A API de antes não toca as colunas novas e não conhece as
etapas novas; nenhuma linha fica nelas antes de a API nova registrar uma análise.

- **Site antes da API**: o botão só aparece com a ação na leitura (`acoes`), que a API de antes não
  manda; o `credito` e o `analisar` são opcionais na tela. Os processos em documentos recebidos seguem
  com "Cadastrar nova simulação" até a API subir. O "Nova simulação" da navbar lê só a aba "Simulação":
  nesse intervalo, um processo em documentos recebidos não aparece nele (entra pela C02).
- **API antes do site**: a C01 de antes não conhece a situação `ANALISAR_CREDITO` e cai nela. O Vercel
  costuma publicar antes do Render; se o Render vier primeiro, a janela é a do deploy do Vercel. A C02
  de antes recebe `REGISTRAR_ANALISE_DE_CREDITO` e não o mostra (o painel fica sem ação até o site).
- **Processos abertos antes da task.** Os que estão em documentos recebidos passam a esperar a análise
  para simular (é a regra nova). Os que já passaram dela seguem, sem crédito registrado.

## Fica para depois

- **O follow-up** que o recusado e o condicionado agendam é a **task 71**: ela lê o
  `registrar_analise_de_credito` (ou as colunas do processo) e grava o próximo contato. Esta task só
  encerra o processo e avisa o corretor.
- **Etiquetas e filtros** da fila do Gerente pelo resultado: **task 72**. Hoje o Gerente registra pela
  D05 de cada cliente; não há uma fila "esperando análise" na visão dele (a C01 tem a do correspondente).
- **A carteira** (A03, B04) segue mostrando "Financiamento" para o cliente com o crédito não aprovado:
  o selo de carteira é da 72.
- **O retorno do cliente depois do não aprovado** (quando e como o corretor volta a falar com ele) é da
  71. A tela já recomeça: a B08 oferece a sinalização embaixo do resultado (review da #185).
- **O script `scripts/seed-demo-correspondente.ts`** registra a análise aprovada antes de simular, mas já
  estava para trás antes desta task: da simulação ele tenta o envio à Caixa, que desde o aceite do
  cliente sai de `AGUARDANDO_ASSINATURA` (falta o `RegistrarAceiteDaSimulacao`, do corretor).
- **O pen** não desenha a etapa, o diálogo nem a linha do painel: vão para a lista da task 36. A G04
  segue com o rótulo "Consulta de crédito" do pen, agora usado pelo aviso da análise.

## Pronto quando

- API: `Financiamento.test.ts` (transições, invariantes, condição), `RegistrarAnaliseDeCredito.test.ts`,
  `Financiamento.http.test.ts`, `Repositories.test.ts` (ida e volta e os `CHECK`s), `analiseDeCredito.test.ts`
  (aviso), e as leituras (`ProcessoDoCorrespondente`, `VisaoGeralCorrespondente`, `NegociacaoDoCorretor`,
  `DetalheDaNegociacao`, `SimulacaoDoCorretor`, casos-limite da A07).
- Site: `analiseDeCredito.test.ts` (limite igual ao da API, resultados iguais ao enum), 
  `DialogoDeAnaliseDeCredito.test.tsx`, `acoesDaNegociacao.test.ts`, `novaSimulacao.test.ts`,
  `VisaoGeralConectada.test.ts`, story "C02 Análise de crédito".
- E2E mockado `e2e/analise-de-credito.spec.ts`: C02 condicionado e aprovado, registro por outra pessoa,
  API de antes; D05 do Gerente.
