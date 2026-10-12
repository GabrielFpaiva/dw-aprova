# 45 · Produto · Aceite com documento faltando — design

> Origem: "P2 que ficaram de fora em 29/09" (`docs/BACKLOG.md:160`), da PR #133 (varredura do
> corretor), anexo B, frente A4: "Aceite com documento faltando: card diz que trava, B08 deixa ·
> `lib/hub/acoesDaNegociacao.ts:53` (decisão de produto)"
> (`2026-09-29-supertask-anexo-b-auditoria.md:112`). Task 45 no ClickUp.
>
> **Decidido e implementado (12/10).** O Gabriel escolheu a **opção A** com a dica proposta. Para os
> aceites antigos com documento faltando, ele revisa caso a caso: nada é corrigido sozinho, e a consulta
> só-leitura que os lista está em `docs/aceites-com-documento-faltando.sql`.
>
> Além da spec: sem renda declarada o aceite recusa `RENDA_NAO_DECLARADA`, como a sinalização (a leitura
> já põe `RENDA` no que falta, e a B08 desligava o botão; sem a recusa, a API aceitaria o que a tela
> recusa). E a dica fica à vista, ao lado do "Anexar documentos", além do `title`: no celular não há
> `title`.

## Como é hoje

**Quando acontece.** A sinalização "documentação anexada" só abre o processo com a primeira leva
completa (`conducao/usecases/SinalizarDocumentacaoAnexada.ts:108-115`, `DOCUMENTACAO_INCOMPLETA`).
Então, com o processo em `SIMULACAO`, "documento faltando" quer dizer que algo mudou depois da
sinalização:
- o correspondente **devolveu** um documento da primeira leva (a situação `DEVOLVIDO` não conta como
  chegado: `documentacaoQueFalta` conta só `AGUARDANDO_REVISAO` e `APROVADO`,
  `hub/repositories/DrizzleLeiturasDoCorretor.ts:861-881`);
- ou a renda do cliente mudou e a leva passou a pedir mais (os contracheques da renda formal). A B09
  "conta as vagas de novo com a renda nova" (`corretor/conectadas/DocumentosConectada.tsx:288`).

**O que o card diz.** O próximo passo da B16, com o processo em `SIMULACAO` e documento faltando,
é `ANEXAR_DOCUMENTOS` com `simulacaoPronta` (`lib/hub/proximoPasso.ts:66-71`). O texto é _"A
simulação chegou e está na aba Financiamento. Para o cliente aceitar, falta anexar: {tipos}."_
(`dono/conectadas/ClienteConectada.tsx:214-222`). O card promete uma trava.

**O que a B08 faz.** O botão "Cliente aceitou a simulação" aparece sempre que o processo está em
`SIMULACAO` (`acoesDaNegociacao.ts:56`, `corretor/Negociacao.tsx:198-209`), sem olhar o que falta.

**O que a API faz.** `RegistrarAceiteDaSimulacao`
(`financiamento/usecases/RegistrarAceiteDaSimulacao.ts:35-54`) só confere a transição
`SIMULACAO → AGUARDANDO_ASSINATURA` (`ProcessoCaixa.registrarAceite`, `ProcessoCaixa.ts:108-110`).
Não olha documento.

**O que já foi decidido em volta:**
- **Decisão 1** da supertask: depois do aceite não entra simulação nova, e não há volta à simulação
  no modelo (`2026-09-29-decisoes-da-supertask.md`, item 1; `ProcessoCaixa.registrarSimulacao`,
  `ProcessoCaixa.ts:96-100`). O aceite congela os números.
- **Spec do financiamento:** o aceite é "o que destrava o correspondente a subir o formulário", e a
  completude da **segunda** leva é conferida no envio ao banco (`RegistrarEnvioACaixa`), "não no
  front, que não é fonte de verdade" (`2026-09-17-financiamento-caixa-design.md:277-300`). Essa
  trava ainda não existe (task 03).

Resumo: o card diz uma coisa, a B08 faz outra, e a API não tem regra. Qualquer das duas opções abaixo
alinha as três.

## As duas regras possíveis

### Opção A: o aceite trava enquanto falta documento da primeira leva

**Regra.** O cliente só aceita a simulação com a primeira leva completa, pela mesma conta da
sinalização.

- **API:** `RegistrarAceiteDaSimulacao` confere
  `oQueFalta(exigencias('PRIMEIRA', renda), documentos, negociacaoId)` (`@documento/objects`), como a
  sinalização faz, e recusa com `DOCUMENTACAO_INCOMPLETA` (409, `{ faltam }`), código que o site já
  traduz (`lib/hub/errosDaNegociacao.ts:26`).
  - O usecase ganha `ClienteRepository` e `DocumentoRepository` no construtor, com o
    `biome-ignore` da DI.
  - É a primeira dependência de `financiamento` em `documento`. A task 03 vai criar a mesma para a
    segunda leva no envio.
  - Teste de usecase antes: devolvido na primeira leva recusa; tudo em revisão ou aprovado aceita;
    a segunda leva incompleta não trava o aceite.
- **B08:** `acoesDaNegociacao` recebe `documentacaoQueFalta` (já está na leitura,
  `hub/usecases/DetalheDaNegociacao.ts:66`). Com algo faltando, "Cliente aceitou a simulação" fica
  desabilitado, com a `dica` _"Falta anexar: {tipos}. O aceite espera a documentação completa."_
  O "Anexar documentos" já aparece ao lado (`documentosQueFaltam`, `NegociacaoConectada.tsx:431`).
- **Card da B16:** fica como está. O texto já diz isso.
- **A favor:**
  - a simulação é feita em cima dos documentos da primeira leva (renda, identidade). Um documento
    devolvido pode ser o de renda, e o novo pode mudar a renda e os números;
  - pela decisão 1, depois do aceite não há como refazer a simulação. Aceitar antes de o documento
    voltar é congelar números que talvez não se sustentem;
  - é a regra que o card já promete e que a sinalização já aplica.
- **Contra:**
  - o corretor com o cliente na frente e a simulação na mão não consegue registrar o aceite por
    causa de um RG ilegível que não muda número nenhum. Precisa anexar primeiro, na hora, pelo
    celular, ou voltar depois;
  - a trava pega também o documento que não afeta a simulação.

### Opção B: o aceite não trava; o documento é pendência paralela

**Regra.** O aceite é do cliente sobre os números, e o documento devolvido segue como pendência
dele, cobrada antes do envio ao banco.

- **API:** nada no aceite. A completude da primeira leva passa a ser conferida junto com a da segunda
  no envio ao banco (`RegistrarEnvioACaixa`, a trava da task 03, estendida às duas levas).
- **B08:** fica como está.
- **Card da B16:** o texto muda para não prometer a trava: _"A simulação chegou e está na aba
  Financiamento. Falta anexar de novo: {tipos}. O envio ao banco espera por eles."_ O botão
  principal continua "Anexar documentos" (a urgência é do documento), e o aceite fica na B08.
- **A favor:**
  - não atrapalha o momento da venda;
  - põe a trava no ponto que a spec do financiamento já escolheu para a completude: o envio ao
    banco.
- **Contra:**
  - se o documento que volta muda a renda, a simulação aceita está errada e não há volta
    (decisão 1): o caminho vira cancelar e recomeçar, ou abrir a transição de volta que a decisão 1
    deixou para a task 03;
  - a trava do envio ainda não existe. Até a 03 entrar, nada impede o processo de ir ao banco com a
    primeira leva incompleta.

## Recomendação

**Opção A**, com um recorte: a trava vale para a primeira leva inteira, sem tentar separar "documento
que muda número" de "documento que não muda". Separar exigiria uma lista de tipos que a Caixa pode
mudar, que ninguém mantém. E o caso do RG ilegível se resolve anexando, o que o corretor faz pelo
celular (a B09 em modal já funciona abaixo de 900 px, #138).

O motivo decisivo é a decisão 1: depois do aceite não há volta à simulação. Com a opção B, um
documento de renda devolvido e corrigido depois do aceite deixa o processo preso a números
errados, e a saída é cancelar a venda. A opção A troca esse risco por um atraso de minutos no
aceite.

Se a task 03 abrir a volta de `AGUARDANDO_ASSINATURA` para `SIMULACAO` com novo aceite, a opção B
passa a ser segura, e esta regra pode ser revista.

## Fora do escopo

- A trava da segunda leva no envio ao banco e os marcos de `AGUARDANDO_ASSINATURA` (task 03).
- A volta à simulação depois do aceite (task 03, decisão 1).
- A troca de renda depois da sinalização. Ela já recalcula a leva, e esta spec só consome o
  resultado.

## Perguntas em aberto (para o Gabriel)

1. **A ou B?** Proposta: A.
2. **Com A, a dica do botão desabilitado.** Proposta: _"Falta anexar: {tipos}. O aceite espera a
   documentação completa."_
3. **Com A, e o aceite já registrado com documento faltando** (os processos que já passaram por
   isso)? Proposta: nada retroativo. Eles seguem, e a trava vale daqui para a frente.
4. **Com B, o texto do card.** Proposta: _"Falta anexar de novo: {tipos}. O envio ao banco espera
   por eles."_

## Pronto quando

**Com A**
- **Teste de usecase** (`RegistrarAceiteDaSimulacao`, repositórios Mock), escrito antes:
  - primeira leva com um `DEVOLVIDO` recusa `DOCUMENTACAO_INCOMPLETA` com o tipo em `faltam`, e o
    processo segue em `SIMULACAO`, sem evento de auditoria;
  - tudo em `AGUARDANDO_REVISAO` ou `APROVADO` aceita;
  - renda trocada para formal sem contracheque recusa;
  - segunda leva incompleta não impede.
- Teste HTTP: o 409 com `DOCUMENTACAO_INCOMPLETA`.
- **Teste de `acoesDaNegociacao`:** com `documentacaoQueFalta` não vazio e o processo em `SIMULACAO`,
  o aceite vem desligado. O tipo passa de `boolean` para `EstadoDoBotao`.
- **Teste de `proximoPasso`:** segue igual. O card e a B08 passam a concordar.
- **E2E** (`page.route`): B08 com simulação pronta e um documento devolvido mostra "Cliente aceitou
  a simulação" desabilitado com a dica. Anexar e reler libera. O E2E do percurso (passo 10) segue
  verde, porque nele nada é devolvido antes do aceite.

**Com B**
- Teste de `proximoPasso`/texto do card: o texto novo.
- A trava da primeira leva entra na spec da task 03, como critério dela.

Nos dois casos, `/revisar-pr` antes de abrir.

## Tamanho e dependências

- **A: pequena.** Um usecase com duas dependências novas, uma função de tela, uma dica. Nenhuma
  migration.
- **B: pequena aqui** (texto), e o peso vai para a task 03.
- Depende só da decisão. Conversa com a 03 nos dois casos.
