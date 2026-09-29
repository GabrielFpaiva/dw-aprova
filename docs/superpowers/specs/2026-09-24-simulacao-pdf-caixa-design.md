# Simulação a partir do PDF da Caixa: lê, guarda e entrega ao corretor

> **Status:** desenhada em 24/09/2026 e **não implementada**. Espera a `main` absorver a
> `integracao/2026-09-24` (PRs #60 a #70), que mexe nos mesmos arquivos:
> - papéis (`ADMIN_GERAL` → `DONO`);
> - tipos de notificação;
> - prazo de acesso e limite de arquivo editáveis;
> - migrations até a `0029`.
>
> **Task:** [API · Simulação a partir do PDF da Caixa](https://app.clickup.com/t/86e3cunj1) —
> `86e3cunj1`.
>
> **Base lida:** `origin/main` em `5de6433`, mais as branches abertas de 24/09.
>
> **Fontes:**
> - `docs/fluxo-do-correspondente-2026-09-23.md` (F);
> - `docs/superpowers/specs/2026-09-17-financiamento-caixa-design.md` (S);
> - `docs/superpowers/specs/2026-09-22-hub-correspondente-design.md` (HUBC);
> - `docs/reuniao-correspondente-2026-09-22.md` (R);
> - a descrição da task, reescrita pelo Gabriel em 23/09.
>
> Substitui um rascunho de 22/09 que decidia "sem extração" e "fgts opcional". Os dois caíram.
>
> **Atualização de 24/09, noite:** a integração entrou na `main` pelo PR #74 (`1203415`), e a
> implementação começou. A seção "O que mudou com o #74", logo abaixo, confere esta spec contra
> a `main` nova e diz como cada divergência foi resolvida. Onde ela e o texto antigo discordam,
> vale ela.

## O que mudou com o #74

Conferido na `main` em `1203415`. A spec foi escrita antes do merge, contra `5de6433` e as branches
abertas. Cada linha diz o que a spec supunha, o que a `main` tem e o que a implementação faz.

| # | A spec supunha | A `main` tem | Resolução |
|---|---|---|---|
| M1 | `ADMIN_GERAL` vira `DONO` com a integração (cabeçalho, §4, §5) | **Não virou.** O #74 trouxe a fase 1 do "Hub sem admin" (1A–1E). O `DONO` é a fase 2, que não começou | O papel de gestão continua `ADMIN_GERAL` em todo lugar. Nenhum papel é renomeado |
| M2 | Migrations até a `0029`, e a desta task "com o próximo número livre" (§10) | Vão até a `0034_copia_dos_dados` | A desta task é a **`0035`** |
| M3 | `ObterProcesso` não alcança o corretor (§5) | Continua `[CORRESPONDENTE, ADMIN_GERAL]`. Só que `carregarProcessoDoCliente` **já recorta o corretor** pelo `corretor_id` da negociação: a 1D pôs o `CORRETOR` em `RegistrarContratoAssinado` (e em `AbrirProcessoCaixa`, que o recusa com `USE_A_SINALIZACAO`) | Basta pôr `CORRETOR` nos `papeis` do `ObterProcesso`. O 404 fora do recorte já sai do `carregarProcesso`. A tabela de papéis do `Financiamento.http.test.ts` muda nessa linha |
| M4 | A B08 não tem painel de financiamento, e a spec o desenha (§5) | A 1E-b criou o painel: `FinanciamentoDaNegociacaoLido` (`LeiturasDoHub.ts`) tem `processoId`, `etapa`, `parcelaEstimada` e `entrada`, lidos em `DrizzleLeiturasDoCorretor.financiamentoEPendencia` com um `lateral` que **desempata só por `registrada_em`** | O painel ganha `simulacao: { id, registradaEm, temPdf } \| null` ao lado do que já tem. O `lateral` passa a desempatar por `registrada_em desc, id desc` (decisão 12), e `parcelaEstimada` e `entrada` saem da mesma linha. A linha "Situação", que o painel já tem, mostra "Simulação pronta" na etapa `SIMULACAO` com simulação vigente |
| M5 | A B04 tem aba "Financiamento", e o selo "conta na mesma aba de Financiamento" (§5) | A carteira do corretor tem as abas `EM_NEGOCIACAO`, `AGUARDANDO_DOCUMENTO` e `SEM_NEGOCIACAO`. `FINANCIAMENTO` fica em `EM_NEGOCIACAO`. A reescrita de `espera_documento` pela 1B já está na `main` | `SIMULACAO_PRONTA` entra em `ETAPAS_DO_CLIENTE` e na aba **`EM_NEGOCIACAO`**, que é onde está o `FINANCIAMENTO`: é o que "a mesma aba" queria dizer. No `case`, fica depois de `espera_documento` e antes de `FINANCIAMENTO`, como a spec pedia. Não é preciso rebasear nada |
| M6 | "A integração acrescenta 4 tipos de notificação e `TIPOS_OBRIGATORIOS`" (§5) | O enum ganhou `DESISTENCIA_AVISADA`, `NEGOCIACAO_CANCELADA`, `AVISO_LGPD`, `CONSULTA_DE_CREDITO` e `PROCESSO_ATRIBUIDO` (`0033`). `TIPOS_OBRIGATORIOS` é só `AVISO_LGPD`. O site espelha a lista da G04 em `lib/hub/alertas.ts` | `SIMULACAO_PRONTA` entra no fim do enum, com preferência na G04 (não é obrigatório). A migration só faz o `ADD VALUE`, sem usar o rótulo (a armadilha de `schema/financiamento.ts`). O site ganha o rótulo em `alertas.ts` |
| M7 | Fallback da notificação: "`responsavelOuAdministradores` hoje, o Dono depois" | Igual: `responsavelOuAdministradores` em `shared/notificacao/regras.ts` | Sem mudança |
| M8 | O raio do `fgts` (§7), com as linhas de `5de6433` | As linhas andaram, e o #74 trouxe **dois leitores novos** do `fgts`: a cópia dos dados do titular (`titular/repositories/DrizzleLeiturasDaCopia.ts`, `LeiturasDaCopia.ts` e `titular/objects/PdfLibMontadorDaCopia.ts`, que escreve "FGTS de R$ …" na cópia), mais os testes deles | O `fgts` sai também da cópia do titular: a frase da simulação perde o "FGTS de …". A lista do §7 foi reconferida na `main` nova (abaixo) |
| M9 | A A08 talvez não sobreviva à `hub-sem-admin` (§7, §8) | A A08 (`wv05h`) continua no grupo `admin` da fidelidade, e `DetalheDoProcesso` continua `[ADMIN_GERAL]` | A A08 perde o `fgts` como a C02 |
| M10 | O limite de arquivo é fixo, 10 MiB, "editável na G05 depois da integração" (§3) | A G05 edita o limite (`0031`, `limiteDeArquivoVigenteMb` em `@regra/repositories`), e o bucket o acompanha. O teto técnico é `TETO_DE_ARQUIVO_BYTES` (50 MB) | O passo 1 confere o tamanho declarado contra o limite vigente, como `IniciarAnexo`. Os passos 3 e 5 conferem o tamanho real contra o teto, como `ConfirmarAnexo`: quem subiu dentro do limite não é reprovado se ele baixar depois |
| M11 | A trilha de etapas e o "processo parado" leem `evento_auditoria` de `processo_caixa` (§4, §9) | Igual (`Candidatos.ts`, `etapasDoProcesso`) | Sem mudança: `iniciar_pdf_da_simulacao` fica em `processo_caixa` com `dados: {}` (conta como movimento do correspondente e não entra na trilha), e o download fica em `simulacao` |
| M12 | A etapa `AGUARDANDO_ASSINATURA` existe depois do aceite (§"Onde isto fica", item 4 do "Em aberto") | Não existe: é da [Etapa pós-simulação](https://app.clickup.com/t/86e3cunjb). `ProcessoCaixa.registrarSimulacao` aceita qualquer etapa viva | Nada muda em `registrarSimulacao`. O item 4 continua aberto, e as duas saídas continuam possíveis (ver "Em aberto") |

**A cópia do titular e os campos novos.** Além do M8, a cópia dos dados (`titular`) lê a simulação e
não conhece os campos novos: nascimento e renda de cada proponente, as sete perguntas e o próprio
PDF. Esta task não os acrescenta à cópia. Fica como observação para o Gabriel: é pergunta de LGPD
(o que entra na cópia), não de implementação. O proponente pode ser outra pessoa que não o titular.

### Os pontos em aberto, depois do #74

1. **PDF obrigatório:** segue a recomendação (a). O `RegistrarSimulacao` exige a chave do PDF.
   `auditoria.dados.comPdf` continua gravado, para a opção (b) não pedir migração de dado se um
   dia for escolhida.
2. **Nome original:** segue a recomendação. Não há coluna `pdf_nome_original`, e o download sai
   como `simulacao-<data da simulação>.pdf`.
3. **F:246-251:** continua para o Gabriel confirmar. Nada nesta task depende da resposta.
4. **Simulação nova em `AGUARDANDO_ASSINATURA`:** continua para o Gabriel ou o correspondente.
   A etapa não existe, então nada aqui a bloqueia nem a libera: `registrarSimulacao` continua
   aceitando qualquer etapa viva, e o aviso `SIMULACAO_PRONTA` sai a cada simulação registrada.
   Quem criar a etapa decide se ela entra na lista de etapas que aceitam simulação nova.
   **Decidido em 29/09** (`2026-09-29-decisoes-da-supertask.md`, item 1): não entra. Simulação
   nova só em `DOCUMENTOS_RECEBIDOS` e `SIMULACAO`, as etapas em que a C02 a oferece.

### O §7 reconferido na `main` nova

**API:** `schema/financiamento.ts` (coluna e check), `Simulacao.ts`, `usecases/schemas.ts`,
`DrizzleLeiturasDoCorrespondente.ts` (a consulta da C02), `DrizzleLeiturasDoHub.ts` (a da A08),
`LeiturasDoHub.ts` (`DetalheDoProcessoLido` e `SimulacaoLida`), `ProcessoDoCorrespondente.ts`,
`DetalheDoProcesso.ts`, e a cópia do titular (`DrizzleLeiturasDaCopia.ts`, `LeiturasDaCopia.ts`,
`PdfLibMontadorDaCopia.ts`).

**Site:** `CadastrarSimulacao.tsx`, `CadastrarSimulacao.stories.tsx`, `CadastrarSimulacaoConectada.tsx`,
`correspondente/conectadas/processo.ts`, `admin/conectadas/ProcessoConectada.tsx` e
`admin/ProcessoCaixa.stories.tsx`.

**Testes e seed:** `tests/support/financiamento.ts`, `tests/support/hub.ts`,
`scripts/seed-demo-correspondente.ts`, `Financiamento.test.ts`, `FinanciamentoUsecases.test.ts`,
e os testes da cópia (`LeiturasDaCopia.test.ts`, `PdfLibMontadorDaCopia.test.ts`).

**Pen:** C04 `YjEGi`, nó `bJVHu`; A08 `wv05h`, nó `nDMWi`. A C02 continua sem FGTS no pen.

## O problema

O correspondente monta a simulação no simulador da Caixa, fora do Hub, e hoje redigita oito números
na C04. O simulador gera um PDF ("SIMULAÇÃO - Simula Operação Imobiliária") com esses números e com
muito mais. É esse PDF que o corretor mostra ao cliente. Hoje o corretor não alcança o processo nem
a simulação (`ObterProcesso.ts:24`).

## Onde isto fica na jornada

A simulação é o passo 5 da jornada da entrevista (F:87): o correspondente monta e devolve. Depois o
corretor mostra ao cliente por WhatsApp, fora do Hub (F:88, F:248-249). Em seguida ele marca o
aceite, que leva o processo a `AGUARDANDO_ASSINATURA` (S:51-55, S:599).

Esta task **não cria etapa**. O aceite e os outros marcos são da
[Etapa pós-simulação](https://app.clickup.com/t/86e3cunjb).

## Decisões

| # | Decisão | Escolha | Quem / por quê |
|---|---|---|---|
| 1 | Ler os campos do PDF | **Sim.** O correspondente sobe o PDF, os campos vêm preenchidos, ele confere, corrige se preciso e salva | Gabriel (task, 23/09) e Cauet (24/09). Com os números estruturados, o app, o corretor e o correspondente leem a simulação sem abrir o PDF |
| 2 | Quais campos | **Todos os do PDF** (seção 1) | Cauet, 22/09. A task deixa a escolha para a implementação |
| 3 | `fgts` | **Sai da `Simulacao`.** Saem coluna, check, entidade, schemas, leituras, site e `.pen` | Gabriel, 23/09: "o fgts eh enviado do cliente, n tem nada a ver com a simulacao" (F:300-316, S:203-223). A pergunta "3 anos de FGTS" do PDF **fica**: é outra coisa |
| 4 | O PDF é `Documento`? | **Não.** Mora em colunas da própria `simulacao` | S:619-634. `Documento` arrastaria checklist, revisão, prazo de acesso e o ritual do C07 |
| 5 | Onde o arquivo mora | **O bucket de documentos, na chave `simulacao/<processoId>/<uuid>.pdf`** | Mesmo bucket e mesma URL assinada (S:619-623), com prefixo próprio (task). Precedente: `galeria/` |
| 6 | Ordem do upload | **O arquivo sobe primeiro. A linha `simulacao` só nasce no "Salvar", já com as colunas do arquivo** | Diverge da frase da task ("a linha nasce… uma confirmação fecha"). Segue S:636-637 ("as colunas do arquivo são gravadas no nascimento e não mudam depois") e o append-only (S:650). Se a linha nascesse antes, precisaria de estado `ENVIANDO`, de `atualizar` no repositório e de varredura, e os 4 leitores teriam de ignorá-la. O "confirma" de S:622-623 é a conferência feita no `RegistrarSimulacao` |
| 7 | Alcance do corretor | **`ObterProcesso` aceita `CORRETOR`**, recortado pelo corretor da negociação. Fora do recorte a resposta é 404, **nunca 403** | Gabriel (task; S:575, S:589-591). `carregarProcesso.ts:28` já recorta e responde `PROCESSO_NAO_ENCONTRADO` |
| 8 | Prazo do corretor | **Nenhum.** Quem alcança o processo alcança o PDF | S:625-629 põe "acesso que expira em 30 dias" entre o que não se aplica à simulação. F:71 diz "aberto para quem alcança o processo" |
| 9 | Download | **Sem finalidade e sem carimbo, mas auditado.** Caminho separado do `BaixarDocumento`, de propósito | F:69-76, S:605-615 e a task. O motivo fica escrito no código e no teste, lado a lado com o C07, para ninguém "uniformizar" |
| 10 | "Simulação pronta" para o corretor | **Selo na B04, linha e botões no painel da B08, e notificação nova `SIMULACAO_PRONTA`** | Cauet, 22/09. As fontes não pedem nem vetam: F só avisa o corretor do formulário (F:90). É uma leitura (processo em `SIMULACAO` com simulação vigente) e some sozinha quando o aceite leva a `AGUARDANDO_ASSINATURA` |
| 11 | C04 | **A tela continua e ganha a aba "Anexar PDF da Caixa"**. A aba é a porta de entrada: sobe o arquivo e preenche a aba de dados | Cauet, 22/09, ajustado à extração |
| 12 | Simulação vigente | **A última registrada (`registrada_em desc, id desc`), igual nos quatro leitores** | S:225. Hoje cada leitor desempata de um jeito: o repositório por `id desc`, a C02 por `id asc`, a A08 e a B08 sem desempate. A data do PDF é dado, não critério |
| 13 | O cliente | **Vem do processo em que o PDF foi subido, nunca do PDF** | R:71-72 e a task. O PDF não tem nome nem CPF. Vira comentário no código |

## Em aberto: para o Cauet e o Gabriel

1. **Sem o PDF da Caixa, o correspondente pode cadastrar à mão?**
   - **(a) Não: o PDF é obrigatório.** Recomendado. Toda simulação tem o arquivo original da Caixa,
     que é o que o corretor mostra, e é o modelo "um PDF por simulação" de S:636-637.
   - **(b) Sim.** Então a API gera um PDF da DW com a logo: `pdf-lib`, Helvetica WinAnsi e a logo
     de `packages/site/public/brand/logo.png` copiada para `packages/api/assets/`. É mais trabalho
     (gerador, layout, testes), e o cliente passa a receber dois tipos de PDF.
2. **Guardar o nome original do arquivo?** S:619-620 e a task dizem que sim. Só que o nome do
   arquivo é o único lugar onde aparece o nome do cliente (R:71-72: o arquivo vem como "<nº> - NOME DO CLIENTE.pdf").
   **Recomendado: não guardar.** Ficam chave, tipo e tamanho, e o download sai como
   `simulacao-<aaaa-mm-dd>.pdf`.
3. **F:246-251 é ambíguo.** O título fala do formulário, mas a citação fala em "mostrou a
   simulação… enviou por wpp". Não muda esta task, mas convém o Gabriel confirmar que o PDF da
   simulação "vai no hub do correspondente para o corretor".
4. **Nova simulação depois do aceite.** HUBC:110 oferece `CADASTRAR_SIMULACAO` "antes do envio",
   mas HUBC:72 e HUBC:193-194 não a oferecem em `AGUARDANDO_ASSINATURA`. Se a nova simulação for
   permitida ali, ela avisa o corretor de novo (decisão 10) e não volta a etapa.

## 1. Os campos

As colunas novas de `simulacao` aceitam nulo, e assim as simulações antigas continuam válidas. A
obrigatoriedade é da entidade (`Simulacao.criar`). O `restore` aceita os nulos.

**Resultado da simulação**

| Rótulo no PDF | Campo | Tipo | Nova simulação |
|---|---|---|---|
| Valor de Avaliação | `valorAvaliacao` | dinheiro | obrigatório |
| Valor de Compra e Venda/Saldo Devedor Portabilidade | `valorUnidade` (existe) | dinheiro | obrigatório |
| Valor do Financiamento/Empréstimo | `valorFinanciado` (existe) | dinheiro | obrigatório, > 0 |
| Valor da Entrada | `entrada` (existe) | dinheiro | obrigatório |
| Valor do Subsídio (Complemento) | `subsidio` (existe) | dinheiro | obrigatório |
| Cota Máxima de Financiamento | `cotaMaximaPct` | percentual | obrigatório |
| Comprometimento da Renda | `comprometimentoRendaPct` | percentual | obrigatório |
| Prazo | `prazoMeses` (existe) | meses, 1–420 | obrigatório |
| Prazo Máximo | `prazoMaximoMeses` | meses, 1–420 | opcional |
| Prazo de Carência | `carenciaMeses` | meses, ≥ 0 | opcional |
| Sistema de Amortização/Indexador | `sistemaAmortizacao` | texto | obrigatório |
| Seguradora | `seguradora` | texto | opcional |
| Tipo de Pagamento | `tipoPagamento` | texto | opcional |
| 1ª Prestação | `parcelaEstimada` (existe) | dinheiro | obrigatório, > 0 |
| Juros Nominais | `jurosNominais` | texto | obrigatório |
| Juros Efetivos | `jurosEfetivos` | texto | obrigatório |
| % Desconto Taxa de Juros | `descontoJurosPct` | percentual | opcional |

**Dados da operação** (bloco de baixo do PDF)

Alguns rótulos desse bloco repetem o de cima: Valor do Imóvel, Entrada, Financiamento, Prazo de
Amortização, Carência, Sistema e Data de Nascimento. São os mesmos campos.

| Rótulo no PDF | Campo | Tipo | Nova simulação |
|---|---|---|---|
| Tipo de Pessoa | `tipoPessoa` | texto | opcional |
| Tipo de Financiamento | `tipoFinanciamento` | texto | opcional |
| Cidade | `cidade` | texto | opcional |
| Item de Produto | `itemProduto` | texto (pode quebrar em duas linhas) | obrigatório |
| Renda Bruta | `rendaConsiderada` (existe) | dinheiro | obrigatório |
| Prazo de Construção | `prazoConstrucaoMeses` | meses, ≥ 0 | opcional |
| Data da Simulação | `dataSimulacao` | data | obrigatório |

**Proponentes:** tabela filha `simulacao_proponente`.
- Colunas: `simulacao_id`, `ordem`, `nascimento` (date), `renda` (dinheiro), `participacao_pct`.
- PK (`simulacao_id`, `ordem`), com `ON DELETE CASCADE` e RLS ligado.
- Checks: renda ≥ 0; participação > 0 e ≤ 100.
- Uma simulação nova tem pelo menos um proponente.
- As participações **não** precisam somar 100%, pelo mesmo motivo de "a entidade não fecha a conta"
  (S:229-237).

**As sete perguntas** (boolean, obrigatórias):

| Chave | Pergunta no PDF |
|---|---|
| `fgtsTresAnos` | Possui 3 anos de trabalho sob regime do FGTS somando-se todos os períodos trabalhados? |
| `subsidioAnterior` | Proponente ou o imóvel, objeto do financiamento, já foi beneficiado com subsídio concedido pelo FGTS/União: |
| `relacionamentoCaixa` | Você tem ou gostaria de ter relacionamento com a Caixa? |
| `servidorPublico` | Algum dos participantes é Servidor Público? |
| `creditoSalarioOuPrevidencia` | Você tem ou gostaria de ter crédito salário na CAIXA ou produto de Previdência? |
| `maisDeUmComprador` | Possui mais de um comprador e/ou dependente na proposta? : |
| `loteAlienado` | O Lote onde a construção será edificada está alienado e/ou hipotecado? |

**Tipos no banco:**
- dinheiro: `numeric(12,2)`, como hoje;
- percentual: `numeric(5,2)`, de 0 a 100;
- meses: `integer`;
- data: `date`;
- texto: `text`, aparado, até 120 caracteres;
- perguntas: `boolean`.

Os juros ficam como **texto, exatamente como o PDF imprime**. Eles juntam indexador e taxa ("TR +
x% a.a."), e nada no Hub calcula com eles.

**Colunas do arquivo** em `simulacao`:
- `pdf_chave`, `pdf_tipo` e `pdf_tamanho_bytes`;
- `pdf_nome_original`, **só se** o item 2 do "Em aberto" decidir guardar.

As colunas são nulas nas simulações antigas. Numa simulação nova são obrigatórias, a não ser que o
item 1 do "Em aberto" abra o cadastro à mão.

## 2. A leitura do PDF

**Verificado em 24/09** contra o PDF real da reunião, localmente e sem copiar nada para o
repositório:

- **Lib:** `unpdf` (pdf.js) roda no Bun 1.4 sem dependência nativa. É dependência nova de
  `packages/api`: hoje não há lib de extração (`package.json:18` só tem `pdf-lib`).
- **Páginas:** a página 1 tem cerca de 110 itens de texto, cada um com posição. A página 2 vem
  vazia.
- **Origem:** é PDF gerado por sistema (Chrome/Skia), então não precisa de OCR.

**Layout** (A4, coordenadas em pontos):

- **Duas colunas.** Os rótulos terminam em ":" e ficam alinhados à direita: perto de x≈160 na
  esquerda e x≈433 na direita. Os valores começam em x≈164 e x≈437.
- **Rótulo e valor na mesma linha** (y ± 4). Rótulo que quebra linha vira dois itens, com o valor no
  meio deles. Exemplos: "Valor do" + "Financiamento/Empréstimo:", "Valor do Subsídio" +
  "(Complemento):".
- **Proponentes:** tabela com cabeçalho "Data de Nascimento | Renda Individual | Participação" e
  uma linha por proponente. Depois vem "N item(ns) encontrado(s)".
- **As 7 perguntas** ficam no fim. O valor de cada uma é um item separado: "Sim" ou "Não".

**Formatos** (não são uniformes):

| Campo | Formato |
|---|---|
| Dinheiro | `R$ 999.999,99` |
| 1ª Prestação | `999,99`, sem "R$" |
| Cota, comprometimento e desconto | `99,99%`, `99%`, `9,9%` (número de casas varia), com vírgula |
| Juros | `TR + 9.9999% a.a.`, com **ponto** |
| Participação | `999.99%`, com **ponto** |
| Prazos | `420 meses`. "Prazo de Amortização" vem sem unidade |
| Datas | `dd/mm/aaaa` |

Podem vir vazios: Prazo de Construção e Carência (esta no bloco de baixo).

**O parser:** `LeitorDeSimulacaoCaixa`, um port com implementação `unpdf` e um `Mock`.
- **Como lê:** agrupa os itens por linha, casa cada rótulo conhecido com o valor à direita (na mesma
  coluna e na mesma faixa de y) e converte o valor pelo formato do campo.
- **Resultado parcial:** `{ campos: Partial<…>, naoEncontrados: string[] }`. O que não foi achado
  fica vazio para o correspondente completar.
- **PDF que não é do simulador:** 422 `PDF_NAO_RECONHECIDO`. Detecta pela falta do título
  "SIMULAÇÃO - Simula Operação Imobiliária" ou do "RESULTADO DA SIMULAÇÃO".
- **Recusado antes de ler:** mais de uma página com texto, ou arquivo acima do limite.
- **Dado pessoal:** nada do que a leitura devolve identifica o cliente (decisão 13). Nascimento e
  renda do proponente não vão para log nem para a auditoria.

## 3. O fluxo

```
1. POST /processos-caixa/:id/simulacoes/pdf           (correspondente)  → { chave, url, expiraEm }
2. PUT <url>                                          (navegador → storage)
3. POST /processos-caixa/:id/simulacoes/pdf/leitura   (correspondente)  { chave } → { campos, naoEncontrados }
4. o correspondente confere e corrige na C04
5. POST /processos-caixa/:id/simulacoes               (correspondente)  { ...campos, pdf: chave }
```

- **`IniciarPdfDaSimulacao` (passo 1).** Gera a chave e a URL assinada, sem gravar linha. Tem o
  mesmo alcance do `RegistrarSimulacao`: o correspondente da negociação, com o processo vivo.
- **`LerPdfDaSimulacao` (passo 3).** Baixa o objeto, confere o arquivo (abaixo) e roda o leitor. Não
  grava nada, e a auditoria é `somente-leitura`.
- **`RegistrarSimulacao` (passo 5).** Confere o arquivo de novo e grava a simulação com as colunas
  do PDF, numa linha só. Grava **o que o correspondente conferiu**, não o que o leitor achou, porque
  ele pode ter corrigido.

**Conferência do arquivo** (passos 3 e 5):
- o prefixo é `simulacao/<este processo>/`; se não for, `PDF_INVALIDO`. É isso que impede o PDF do
  cliente A de parar no cliente B;
- o objeto existe; se não, `PDF_NAO_ENVIADO`;
- o tamanho está dentro do limite do bucket: 10 MiB na `main`, editável na G05 depois da
  integração;
- o tipo é `application/pdf`;
- os primeiros bytes são `%PDF-`, porque o tipo é só o que o navegador declarou.

**Arquivo que sobe e nunca vira simulação** fica no bucket, sem linha. A varredura de hoje
(`RecolherAnexoAbandonado`) só olha a tabela `documento`. Varrer o prefixo `simulacao/` por idade
fica anotado para depois, junto com a política de retenção.

## 4. O download

`POST /simulacoes/:id/pdf`, com `resposta: 'arquivo'`. É o mesmo formato do `BaixarDocumento`, mas
**num usecase separado**, o `BaixarPdfDaSimulacao`.

- **Papéis:** o correspondente e o corretor da negociação, e o papel de gestão (hoje `ADMIN_GERAL`,
  `DONO` depois da `hub-sem-admin`). O alcance é o de `carregarProcessoDoCliente` em modo leitura.
- **Sem finalidade e sem carimbo.** Um comentário no usecase diz por quê (F:69-76): o corretor
  mostra a simulação ao cliente o tempo todo, e o ritual atrapalharia mais do que protegeria.
- **Auditoria:** `baixar_pdf_da_simulacao`, com `entidade: 'simulacao'` e **não** `processo_caixa`.
  Evento em `processo_caixa` de autor que não seja SISTEMA zera o relógio do "processo parado"
  (`rotina/repositories/Candidatos.ts:70-73`) e entra na trilha de etapas das telas.
- **Nome:** `simulacao-<dataSimulacao>.pdf`.
- **Simulação antiga, sem PDF:** 404 `PDF_DA_SIMULACAO_INEXISTENTE`.

## 5. O corretor

### `ObterProcesso`

Passa a aceitar `CORRETOR`. A tabela de papéis de `Financiamento.http.test.ts:150-178` muda.

### B08 · Negociação

- A leitura `financiamentoEPendencia` (`DrizzleLeiturasDoCorretor.ts`) passa a trazer a simulação
  vigente, `{ id, registradaEm, temPdf }`, com o desempate da decisão 12.
- Com a etapa em `SIMULACAO`, a linha "Situação" mostra **"Simulação pronta"**.
- Enquanto houver simulação vigente com PDF, o painel "Financiamento" mostra **Ver PDF** (abre numa
  aba) e **Baixar PDF**.

### B04 · Meus clientes

- A redução da etapa ganha `SIMULACAO_PRONTA` ("Simulação pronta", tom `info`) quando o processo
  vivo está em `SIMULACAO`.
- Na ordem, entra depois de "documentos" e antes de "financiamento", e conta na mesma aba de
  "Financiamento".
- A `hub-sem-admin-fase-1b` reescreve `espera_documento` nesse mesmo SQL. Rebasear antes de mexer.

### Notificação `SIMULACAO_PRONTA`

- **Enum:** valor novo em `tipo_notificacao`.
- **Regra:** `registrar_simulacao → simulacaoPronta`, em `REGRAS_POR_ACAO`.
- **Destinatário:** o corretor da negociação. Se ele estiver inativo, o fallback:
  `responsavelOuAdministradores` hoje, o Dono depois da `hub-sem-admin`.
- **Texto:** título "Simulação pronta"; descrição "{cliente} · {empreendimento} · {unidade}".
- **E-mail:** só título e link.
- **Frequência:** toda simulação registrada gera aviso.
- **Integração:** ela acrescenta 4 tipos e `TIPOS_OBRIGATORIOS`. O `ALTER TYPE … ADD VALUE` não pode
  ser usado na mesma transação da migration (há um comentário sobre isso em `schema/financiamento.ts`
  na integração).

## 6. A C04 (correspondente)

A tela mantém o que tem e ganha duas abas: **"Anexar PDF da Caixa"** (a primeira) e **"Dados da
simulação"**.

- **Anexar:**
  - área de envio "PDF · até N MB", no padrão da B09;
  - ao escolher o arquivo, a tela faz os passos 1 a 3, mostra "Lido: X de Y campos" e lista o que
    não foi achado;
  - depois leva para a aba de dados.
- **Dados:**
  - os campos de hoje, sem o FGTS, mais os novos;
  - agrupados nas seções do PDF: Resultado, Proponentes (lista com "Adicionar proponente") e Dados
    da operação;
  - as 7 perguntas em sim/não;
  - campo que veio do PDF leva uma marca discreta ("do PDF"); campo não encontrado fica vazio, com
    erro no próprio campo.
- **"Salvar simulação":** um botão só, fora das abas.
- **Erros:** voltam por campo (`Campo.erro`). Os `PDF_*` voltam na aba de anexo.

## 7. O FGTS sai

A lista de S:212-221 e da task, conferida na `main`:

**API**
- `schema/financiamento.ts:79` (coluna) e `:92` (check);
- `Simulacao.ts:8` e `:31`;
- `usecases/schemas.ts:11`;
- `DrizzleLeiturasDoCorrespondente.ts:230`, `:236` e `:250`;
- `DrizzleLeiturasDoHub.ts:882` e `:917`;
- `LeiturasDoHub.ts:259` e `:622`;
- `ProcessoDoCorrespondente.ts:49`;
- `DetalheDoProcesso.ts:37`.

**Site**
- `CadastrarSimulacao.tsx:29` e `:44`;
- `conectadas/processo.ts:42`;
- `CadastrarSimulacaoConectada.tsx:19` e `:30`;
- `admin/conectadas/ProcessoConectada.tsx:34`;
- stories `admin/ProcessoCaixa.stories.tsx:42` e `correspondente/CadastrarSimulacao.stories.tsx:21`.

**Pen**
- C04 `YjEGi`, nó `bJVHu`;
- A08 `wv05h`, nó `nDMWi`;
- **a C02 não desenha FGTS no pen.** S:208 diz que desenha, mas o JSON não tem.

**Testes e seed**
- `tests/support/financiamento.ts:36`;
- `tests/support/hub.ts:199`;
- `scripts/seed-demo-correspondente.ts:185`;
- `FinanciamentoUsecases.test.ts:35`;
- `Financiamento.test.ts:12` e `:93`.

**App:** não muda. `ObterMeuFinanciamento` não expõe o campo.

As linhas valem para a `main` em `5de6433`. Reconferir depois da integração, porque a `hub-sem-admin`
tira a A08 do admin.

## 8. Desenho (pen) e fidelidade

Nenhum frame desenha nada disto hoje, nem na `main` nem nas branches. C04, B04 e B08 estão iguais
desde 22/09. O que desenhar em `design/dw-hub.pen`:

- a C04 (`YjEGi`) sem FGTS, com as abas e os campos novos;
- um frame novo para a aba "Anexar PDF", com os estados "lendo", "lido" e "não reconhecido";
- a B08 (`P8i5D`) com "Simulação pronta" e Ver/Baixar PDF;
- um estado da B04 (`nHnV7`) com o selo;
- a A08 (`wv05h`) sem FGTS, se a tela sobreviver à `hub-sem-admin`.

A entrega fecha com `bun fidelity --group correspondente` e `--group corretor` saindo com 0.

## 9. Auditoria

| Ação | Entidade | `dados` |
|---|---|---|
| `registrar_simulacao` | `processo_caixa` | `{ etapa, comPdf: boolean }` |
| `iniciar_pdf_da_simulacao` | `processo_caixa` | `{}` (sem `etapa`, então não entra na trilha) |
| `baixar_pdf_da_simulacao` | `simulacao` | `{}` |

Nenhuma leva valor, nascimento, renda nem nome de arquivo. A leitura do passo 3 é
`somente-leitura`.

## 10. Migration

Uma só, com o próximo número livre **depois que a integração entrar na `main`**. Hoje a `main` vai
até a `0022`, e as branches abertas ocupam da `0023` à `0029`. Ela leva:

- as colunas novas;
- a remoção de `fgts` e do check;
- a tabela `simulacao_proponente`;
- o `ADD VALUE 'SIMULACAO_PRONTA'`.

## 11. Testes

Rodam de dentro de `packages/api`, com `bun test` e o Postgres na 5437.

1. **Leitor:**
   - o fixture (abaixo) lido campo a campo;
   - rótulo em duas linhas;
   - item de produto em duas linhas;
   - campos vazios;
   - formatos com ponto e com vírgula;
   - PDF que não é do simulador;
   - PDF com texto em duas páginas.
2. **Entidade:**
   - cada campo obrigatório com o valor que o viola;
   - `restore` de linha antiga com nulos;
   - percentual fora de 0–100;
   - texto acima de 120 caracteres;
   - simulação sem proponente;
   - valor mal formado vindo do leitor é recusado do mesmo jeito que o digitado.
3. **Usecases com Mock:**
   - ler e registrar com PDF;
   - PDF de outro processo: a regra "A nunca vira B";
   - PDF que não subiu;
   - PDF sem `%PDF-`;
   - só o correspondente da negociação inicia.
4. **Contrato do repositório (Mock e Drizzle):** proponentes em ordem e desempate da vigente.
5. **Constraints contra o Postgres:** `simulacao_proponente` e percentuais.
6. **HTTP:**
   - a tabela de papéis, com `ObterProcesso` para o corretor;
   - corretor de outra negociação recebe **404**;
   - as rotas novas;
   - **lado a lado:** baixar o PDF da simulação não pede finalidade, não carimba e grava auditoria;
     baixar o documento do cliente continua exigindo finalidade e carimbando.
7. **Notificação:** avisa o corretor; com ele inativo, avisa o fallback; o e-mail sai sem dado do
   cliente.
8. **Leituras:** B04 com `SIMULACAO_PRONTA`; B08 com a vigente; o desempate nos 4 leitores.
9. **Hub:** stories com dado fixo e a régua de fidelidade.

**Fixture de extração.** Nem o PDF real nem nenhum valor dele entram no repositório (R:97-98). São
duas camadas:

- **(a) PDF sintético, gerado no próprio teste** com `pdf-lib`. Leva os mesmos rótulos nas mesmas
  coordenadas do layout da seção 2, com valores inventados. Como o leitor trabalha por posição, ele
  lê o sintético do mesmo jeito que lê o real.
- **(b) Teste do agrupador de itens**, sobre uma lista de `{ str, x, y }` escrita à mão.

Conferir com um PDF de verdade sem nome no arquivo, se a DW mandar um, é trabalho manual, fora da
suíte.

## Fora do escopo

- A etapa `AGUARDANDO_ASSINATURA`, os quatro marcos e o formulário: são da `86e3cunjb`.
- Conformidade e inconformidade: são da `86e3de9g5`.
- O cliente ver a simulação no app. Os números passam a existir; a tela é do app.
- Mudar o C07.
- Varrer PDF de simulação que subiu e não foi salvo, e a política de retenção.
- PDF gerado pela DW, a menos que o item 1 do "Em aberto" escolha (b).
