# 54 · Hub · Contagem de documentos menor que os recebidos — design

> Bug relatado pelo Gabriel: "a contagem de documentos está aparecendo menor: mesmo tendo recebido 8,
> consta 7". Branch `fix/contagem-de-documentos`.

## Onde aparece um número de documentos

| Tela | Número | Lista que ele conta | Antes |
| --- | --- | --- | --- |
| C02 (correspondente) | aba "Documentos N" | `documentos` da própria leitura | `documentos.length`: batia |
| C02 | etapa "Documentos recebidos · N arquivos anexados" | a mesma aba | `count(*)` de tudo fora do `ENVIANDO` |
| B16 (Dono e corretor) | aba "Documentos N" | a B09 embutida | vivos + devoluções abertas, em SQL |
| B08 (corretor) | aba "Documentos N" | a B09 embutida | a mesma conta da B16 |
| B09 | "Primeira leva: faltam N de M · X de Y aprovados" | as vagas das levas | sai das vagas: batia |

Não há contagem de documentos na A07/C01 nem no app do cliente.

## A causa: "recebeu 8, mostra 7" é a C02

Na C02 a etapa se chama **Documentos recebidos** e o complemento dela contava
`count(*) where situacao <> 'ENVIANDO'`: o devolvido que já tem reenvio e o upload abandonado
entravam. A aba Documentos, logo abaixo, lista os vivos e o devolvido só na vaga que nenhum vivo
ocupa. Com sete documentos e um comprovante devolvido e reenviado, a etapa dizia "8 arquivos
anexados" e a aba dizia "Documentos 7". É o mesmo desenho do achado do percurso de 29/09 (a aba dizia
3 com a etapa dizendo 4), que corrigiu a lista e deixou a contagem da etapa com outro critério.

Achado junto, na mesma consulta: a lista filtrava por exclusão (`<> 'ENVIANDO'`), e um contracheque
`ABANDONADO` numa vaga livre entrava na lista. O `outputSchema` da C02 só aceita três situações, e a
leitura inteira caía em `SAIDA_INVALIDA` (500).

## A mesma classe de erro na B16 e na B08

`documentosNaAba` contava "todo vivo + toda devolução aberta". A B09 mostra outra coisa:

- a devolução aberta só aparece se sobra vaga do tipo. Renda formal, quatro contracheques do
  onboarding e o primeiro devolvido: as duas vagas estão cheias, a devolução não aparece, e a conta
  a somava;
- a devolução de um tipo sem vaga para a renda do cliente (extrato de quem não declarou renda
  informal) também não aparece;
- o corretor não vê o documento de negociação anterior quando a atual tem vaga do tipo
  (`foraDasVagasVisiveis`, anexo B item 28). O filtro morava no site, e a contagem da API não o
  conhecia.

Aqui a contagem ficava **maior** que a lista, não menor; não é o relato do Gabriel, mas é o mesmo erro.

## A correção

- **C02.** A etapa conta a mesma lista da aba: `quantidade = documentos.length`, e "por quem" é o
  anexador do documento mais recente dessa lista. A lista filtra pela lista positiva
  (`AGUARDANDO_REVISAO`, `APROVADO`, `DEVOLVIDO`), a mesma de `SituacaoDeDocumentoLida`.
- **B16 e B08.** Lista e contagem saem da mesma função, `checklistDoCliente`
  (`documento/objects/Checklist.ts`): as vagas das duas levas pela renda do cliente, os documentos
  de fora das vagas e o filtro de quem lê. `ListarDocumentosDoCliente` monta a B09 com ela;
  `documentosNaAba` conta `documentosNaLista` do mesmo resultado, com as linhas do banco no formato
  `DocumentoDoChecklist`. `montarChecklist` e `foraDasVagas` ficaram genéricas para aceitar as duas
  formas.
- **O filtro do corretor foi para a API.** `foraDasVagasVisiveis` saiu do site e a
  `ListarDocumentosDoCliente` o aplica quando quem lê é corretor; o Dono (e o correspondente)
  recebe todos. O site usa `outros` como vem. A B16 conta como o leitor vê (`veTudo = !corretorId`);
  a B08, que é do corretor, conta como o corretor vê.

## Decisões

- **O número é o da lista, não o de arquivos.** A etapa da C02 continua escrevendo "N arquivos
  anexados", mas N passa a ser o número de documentos da aba: o comprovante devolvido e substituído
  conta uma vez. Se o Gabriel quiser o total de arquivos que chegaram (reenvios inclusive), é outro
  número, com outro rótulo — não o mesmo "Documentos" com dois valores na tela.
- **O filtro vive onde a contagem pode usá-lo.** Manter a regra no site e copiá-la na API
  reabriria a divergência; a API é a única que conta.
- A lista da C02 continua com o critério próprio (vivos e devolvido por posição na vaga), que é o
  escopo do processo, não o do cliente. O número dela já era o tamanho dela.

## O que foi conferido

- `ContagemDeDocumentos.test.ts` (Postgres): renda formal, quatro contracheques do onboarding com o
  primeiro devolvido, RG, comprovante devolvido e reenviado, FGTS e as duas certidões na negociação,
  e um RG de uma negociação anterior cancelada. B09 do Dono: 9; B16 do Dono: era 10. B09 do
  corretor: 8; B16 e B08 do corretor: eram 10.
- `ProcessoDoCorrespondente.test.ts`: as oito vagas da renda formal e informal, com os dois
  contracheques, um comprovante devolvido e reenviado e um contracheque abandonado — aba 8, etapa
  era 10. E o abandonado numa vaga livre derrubava a leitura.
- Prova do vermelho: com a conta antiga de volta, os três testes da contagem falham (10 × 9,
  10 × 8, 3 × 2) e os três da C02 também; restaurada a correção, passam.
