# Reunião com o correspondente — 22/09/2026

Reunião com o correspondente bancário da DW. Esta nota compara o que ele contou com o que já está
na spec e no código, e aponta o que muda. As tasks que saíram daqui estão no fim.

## A jornada contada por ele

1. Cliente cadastrado com dados simples, e já vai para pré-análise.
2. Um corretor é associado a ele.
3. O corretor conversa com o cliente.
4. O corretor pega o resto dos documentos e manda para o correspondente.
5. O correspondente monta a simulação e devolve.
6. O corretor conversa com o cliente de novo.
7. O corretor mostra o formulário, que vem em PDF.
8. O corretor imprime, e o cliente assina.
9. O papel volta fisicamente para o correspondente.
10. Conformidade ou inconformidade.

Fechamento do lead: assinatura do contrato.

## O que já estava no modelo

- Corretor atribuído ao cliente, por código do link ou por distribuição.
- O corretor fala com o cliente, e o correspondente não. A C02 já diz isso.
- O correspondente recebe os documentos, cadastra a simulação e registra o retorno da Caixa:
  é o `ProcessoCaixa` da `2026-09-17-financiamento-caixa-design.md`.
- O fechamento do lead é o contrato assinado, que o `RegistrarContratoAssinado` já faz: a
  negociação vai a `CONTRATO_ASSINADO` e a unidade é reservada.

## O que muda

### 1. Os documentos chegam em duas levas

**Primeira leva, antes da simulação:**

- documento de identidade: RG, CPF ou CNH;
- um comprovante de residência do mês atual ou de um dos dois anteriores (em setembro, vale
  julho, agosto ou setembro);
- os dois últimos contracheques, se a renda for formal;
- o valor da renda, declarado, e o tipo: formal, informal ou as duas.

**Segunda leva, depois da simulação, junto com os formulários:**

- extrato do FGTS;
- certidão de nascimento;
- certidão de casamento;
- extrato de conta, só para quem tem renda informal.

Impacto no código:

- `QUANTIDADE_NO_ONBOARDING` e o `DOCUMENTOS_EXIGIDOS` da `Jornada` são 4. Passam a ser 2
  contracheques.
- `exigidosNoOnboarding('AUTONOMO')` pede 4 extratos na entrada. O extrato sai do onboarding: o
  informal só declara a renda na primeira leva.
- `TipoRenda` é `CLT` ou `AUTONOMO`. Falta o caso das duas rendas.
- O valor da renda declarada não é guardado em lugar nenhum.
- `EXIGIDOS_NO_PROCESSO` é uma lista única de 9 para todo mundo. Passa a depender da leva e do tipo
  de renda.
- `CARTEIRA_TRABALHO` e `IMPOSTO_RENDA` não aparecem em nenhuma das levas. Eram suposição, como
  o comentário do `TipoDocumento.ts` avisa, e saem da lista.
- A validade do comprovante de residência não tem onde morar: `Documento` não guarda data de
  emissão. Por enquanto quem confere é o revisor.

### 2. A simulação chega como PDF do simulador da Caixa

O correspondente vai subir o PDF que o simulador gera ("SIMULAÇÃO — Simula Operação
Imobiliária"), e os campos saem dele.

- O texto é extraível: é PDF gerado pelo sistema, não digitalização. Não precisa de OCR. A
  página 2 vem em branco.
- **O PDF não identifica o cliente.** Não tem nome nem CPF, só data de nascimento e renda. O nome
  aparece só no nome do arquivo. O cliente vem do processo em que o PDF foi subido, nunca do PDF.
- O PDF precisa ser guardado, porque o corretor vai mostrá-lo ao cliente (passo 6).

Campos do PDF e a `Simulacao` de hoje:

| No PDF | Na `Simulacao` |
|---|---|
| Valor do imóvel / compra e venda | `valorUnidade` |
| Renda bruta | `rendaConsiderada` |
| Valor da entrada | `entrada` |
| Valor do subsídio (complemento) | `subsidio` |
| Valor do financiamento | `valorFinanciado` |
| Prazo | `prazoMeses` |
| 1ª prestação | `parcelaEstimada` |
| — | `fgts` (o PDF não traz) |
| Valor de avaliação | falta |
| Cota máxima de financiamento, comprometimento da renda | falta |
| Sistema de amortização / indexador (ex.: PRICE / TR) | falta |
| Juros nominais e efetivos, desconto na taxa | falta |
| Seguradora, tipo de pagamento | falta |
| Item de produto (ex.: NPMCMV — Imóvel Novo Individual) | falta |
| Data da simulação | falta (hoje só `registradaEm`) |
| Proponentes: nascimento, renda, participação | falta |
| Perguntas de sim/não: 3 anos de FGTS, subsídio anterior, servidor público, mais de um comprador, etc. | falta |

O exemplo recebido na reunião tem dado pessoal de uma cliente real e **não entra no repositório**.
Para teste, pedir à DW um PDF sem nome no arquivo, ou montar um fixture com os valores trocados.

### 3. Entre a simulação e o envio, o processo volta pelo corretor e pelo papel

Hoje o processo vai de `SIMULACAO` direto a `DOCUMENTACAO_ENVIADA`. Pelo relato, no meio
acontece:

1. o corretor recebe a simulação e mostra ao cliente;
2. o corretor mostra o formulário em PDF, imprime, e o cliente assina;
3. o papel assinado volta fisicamente ao correspondente;
4. o cliente manda a segunda leva de documentos.

Só depois disso a documentação vai para a Caixa. O que falta no modelo: o corretor ver a
simulação (hoje `ObterProcesso` é do correspondente e do admin), um registro de "formulários
assinados recebidos" e a segunda leva cobrada antes de `RegistrarEnvioACaixa`.

### 4. Conformidade e inconformidade

É o termo que a Caixa usa. Mapeamento provisório: inconformidade é um retorno `EXIGENCIA`, que
leva a `PENDENCIA`, e conformidade segue a análise. Não está confirmado se é uma etapa própria,
anterior à análise de crédito.

### 5. Pré-análise logo no cadastro

"Cliente cadastrado com dados simples já vai para pré-análise." No modelo, o correspondente só é
atribuído depois que a unidade entra em negociação, e a pré-análise da entrada é a consulta de
crédito (`2026-09-22-consulta-de-credito-design.md`). Se o correspondente faz uma pré-análise
própria antes disso, a regra de atribuição muda.

## O que estava em aberto — respondido em 23/09

As cinco perguntas desta ata foram fechadas na entrevista do dia seguinte. O detalhe de
cada uma, com as palavras do Gabriel e o que arrasta no código, está em
`fluxo-do-correspondente-2026-09-23.md`.

- **Pré-análise:** não é do correspondente. Cliente cadastrado com dados simples vai para
  o **corretor**, e o correspondente só entra depois que o resto dos dados é pedido e
  entregue. A atribuição passa a acontecer quando o corretor sinaliza que a leva está
  completa — e nesse momento a unidade já está escolhida e bloqueada.
- **Conformidade:** não é etapa própria nem julgamento do correspondente. É **o que a
  Caixa devolve**, e só existem dois retornos: conformidade e inconformidade.
  Conformidade é o fim do processo bancário, aprovado e pronto para assinar;
  inconformidade volta para correção. Não existe recusa vinda da Caixa. Isso derruba os
  quatro `TipoRetorno` da spec de 17/09 e as etapas `APROVADO`, `CONTRATO_EMITIDO` e
  `RECUSADO`.
- **Certidões: as duas, sempre.** `CERTIDAO_NASCIMENTO` e `CERTIDAO_ESTADO_CIVIL`
  continuam sendo tipos separados; não há duplicação a resolver.
- **Formulário do passo 7:** o **correspondente** separa e **sobe o arquivo no Hub**, e o
  corretor pega de lá. É outro documento, não a simulação. Quem gera o PDF ainda não foi
  dito, mas deixou de importar para o modelo: o Hub guarda o arquivo que ele subir.
- **Formulários assinados: não precisam ser escaneados.** O Hub **só registra que
  chegaram**, com data e quem registrou. O papel segue para a Caixa fisicamente, como o
  resto da troca com o banco.

Uma coisa nova apareceu na entrevista e não estava nesta ata: **a entrevista de renda
informal**. O Hub não agenda nem lembra nada — o corretor apenas marca que foi feita.

## Tasks

- [API · Documentos em duas levas: checklist por fase e tipo de renda](https://app.clickup.com/t/86e3cunh8)
- [API · Simulação a partir do PDF da Caixa](https://app.clickup.com/t/86e3cunj1)
- [API · Etapa pós-simulação: corretor, formulários assinados e segunda leva](https://app.clickup.com/t/86e3cunjb)

Comentário deixado nas tasks que o relato afeta: onboarding do app (`86e34a903`), consulta de
crédito (`86e3cu3de`), visão do correspondente (`86e34a8zk`) e visão do corretor (`86e34a8yu`).
