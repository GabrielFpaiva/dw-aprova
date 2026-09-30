# Task 66 · Hub · Simulação pelo corretor

Da supertask da reunião de 29/09 (noite), decisão 8 (`2026-09-29-supertask-reuniao-gerente-design.md`):
o corretor ganha as ações da simulação (a C04 e as rotas dela) na carteira dele, com as mesmas regras
do correspondente. A análise de crédito (task 65) continua fora do alcance dele. Sem migration.

## Como é hoje

- As três rotas da C04 aceitam só o correspondente: `IniciarPdfDaSimulacao.ts:42`,
  `LerPdfDaSimulacao.ts:39` e `RegistrarSimulacao.ts:34` (`papeis = [CORRESPONDENTE]`), montadas em
  `financiamento/handlers/internal.ts:51-53`. O corretor recebe 403.
- O alcance já sabe do corretor: `carregarProcesso.ts:26-28` aceita o corretor da negociação do
  processo (é o que `ObterProcesso` e o PDF da B08 usam). É a mesma carteira de
  `carregarNegociacaoNoAlcance`, e a `TransferirCarteira` leva as negociações ativas com os clientes.
- A C04 do site lê a C02 do correspondente (`/hub/correspondente/processos/:id`,
  `CadastrarSimulacaoConectada.tsx`), desenha o menu dele e volta à C02. A página
  (`app/dwhub/(protegido)/financiamentos/[id]/simulacao/page.tsx`) exige `CORRESPONDENTE`.
- A B08 do corretor (`NegociacaoConectada.tsx`) mostra o que o correspondente registrou, o PDF e o
  "Cliente aceitou a simulação"; não tem como chegar à C04.
- "Pode simular" é uma regra só: `ETAPAS_QUE_ACEITAM_SIMULACAO` do `ProcessoCaixa`
  (`DOCUMENTOS_RECEBIDOS`, `SIMULACAO`), a mesma do `CADASTRAR_SIMULACAO` da C02
  (`DrizzleLeiturasDoCorrespondente.ts:157`).

## O que muda

1. **API, escrita.** As três rotas da C04 aceitam `CORRETOR`. Nada mais muda nelas: o alcance é o de
   `carregarProcesso` (outra carteira responde `PROCESSO_NAO_ENCONTRADO`, 404, como o processo
   inexistente — 403 diria que ele existe), a negociação tem de estar ativa, simulação só antes do
   aceite, o mesmo limite da G05 e a mesma trava do PDF de outro processo. O evento de auditoria já
   grava `autor_papel`: a trilha diz que foi o corretor.
2. **API, leitura da B08.** `GET /hub/corretor/negociacoes/:id` ganha `acoes`, hoje só
   `CADASTRAR_SIMULACAO`: processo que admite simulação (`etapaAceitaSimulacao`, exportada do
   `ProcessoCaixa` e usada pelo `aceitaSimulacao` dele) e negociação ativa. É a regra da escrita, lida.
3. **API, leitura da C04 do corretor.** `GET /hub/corretor/processos/:id/simulacao`
   (`SimulacaoDoCorretor`): cliente, unidade, protocolo, a negociação (para a volta), o limite da G05,
   as simulações (a mesma consulta da C02, `simulacoesDoProcesso`) e `acoes`. É o recorte que a C04
   mostra; a C02 inteira (documentos, retornos, a análise) segue só do correspondente.
4. **Site, B08.** "Cadastrar simulação" no painel do financiamento quando a leitura traz a ação
   (`acoesDaNegociacao().cadastrarSimulacao`, que lê `acoes`, sem regra própria). Primário sozinho;
   secundário ao lado do "Cliente aceitou a simulação". Some na visão do Dono.
5. **Site, C04.** A página aceita `CORRETOR`. Para ele, a C04 lê a rota do item 3, desenha o menu do
   corretor (`AREAS_DO_CORRETOR`, Clientes ativo, também no esqueleto e no erro), e "Salvar" e
   "Cancelar" voltam à B08 dele, relida antes de ir. Os erros do "Salvar" que mandam a um lugar o
   mandam aos dele (a negociação, os clientes), não à lista de financiamentos que ele não tem. O
   correspondente segue como estava. Aberta da B16 (a negociação embutida no cliente), a C04 leva
   `?volta=/dwhub/clientes/:id` e volta ao cliente; a volta só vale se for a B08 ou a B16 (sem isso,
   seria redirecionamento aberto) e cai na B08. A leitura da C04 do corretor relê sozinha, como a C02.
   Os erros do anexo que tentar de novo não resolve (processo fora do alcance, negociação encerrada)
   dizem isso, com o texto do papel.
6. **Aviso.** A "Simulação pronta" vai ao corretor da negociação; registrada por ele mesmo, ninguém é
   avisado (a derivação tira o autor).

Leitura (Claude): "carteira dele" é o corretor da negociação do processo, como em todo alcance de
negociação e processo do Hub, e não `cliente.corretor_id` direto: as duas coincidem nas negociações
ativas (a transferência leva as duas), e a escrita exige a negociação ativa.

## Ordem de deploy

O site pode subir antes da API: sem o campo `acoes` na leitura da B08 (API de antes), o botão não
aparece, e ninguém chega à C04 por ele. A API pode subir antes do site: o campo novo é ignorado.

## Fora

- A análise de crédito (task 65) e as outras ações da C02 (envio, retorno, avançar etapa).
- O "Nova simulação" da navbar (A07) e a fila da C01, que são do correspondente.
- O pen: a C04 desenha só o menu do correspondente, e o subtítulo do painel da B08 ("O que o
  correspondente registrou") não muda. Vai para a lista da task 36.
- Aviso ao correspondente quando o corretor simula: a fila dele já mostra o processo em simulação.

## Pronto quando

- `PdfDaSimulacao.test.ts` e `Financiamento.http.test.ts`: o corretor da negociação inicia, lê e
  registra (com `autorPapel` CORRETOR no evento); o de outra carteira recebe 404; o Dono, 403; o
  correspondente como antes.
- `NegociacaoDoCorretor.test.ts` e `SimulacaoDoCorretor.test.ts`: a ação só antes do aceite e com a
  negociação ativa; outra carteira é 404.
- `acoesDaNegociacao.test.ts`, `Negociacao.test.tsx`, `CadastrarSimulacao.test.tsx` e
  `simulacao.test.ts`: o botão só com a ação na leitura; a C04 do corretor com o menu dele e os erros
  que o mandam aos lugares dele.
- `e2e/simulacao-pelo-corretor.spec.ts`: B08 → C04 → B08 com a simulação nova, o Cancelar, e a B08 sem
  o botão depois do aceite e na API de antes.
