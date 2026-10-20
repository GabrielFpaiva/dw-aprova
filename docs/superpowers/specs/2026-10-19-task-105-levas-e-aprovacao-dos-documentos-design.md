# Task 105 — As levas de documentos da corretora e a aprovação obrigatória

Data: 19/10/2026. Base: `main` em `a69b8a4c`. Task no ClickUp ainda não criada (o 103 e o 104 já são do Pablo).
Revê a decisão 5 de `2026-09-28-documentos-em-duas-levas-design.md` (task 57, reunião da noite de 29/09).

## Por que

A Jhulyenne, corretora, disse em 19/10 o que vai em cada leva:

- **primeira:** RG e CPF ou CNH, comprovante de residência, contracheque ou extratos;
- **segunda:** certidão de nascimento, casamento ou divórcio, extratos, e o extrato do FGTS de quem tem carteira
  assinada.

O Cauet confirmou a razão das duas levas: a análise de crédito não precisa de todos os documentos, e pedir tudo de uma
vez esfria o cliente. Na segunda leva ele já está numa parte boa da compra. O corretor esperto junta tudo antes, e
o sistema conta o que ele já anexou; o que não chegou trava o segundo momento. "100% formal não precisa de extrato,
pq o contracheque resolve."

Hoje o sistema diverge em três pontos:

1. o extrato do autônomo está na segunda leva (`Exigencias.ts:33`), e não na primeira;
2. FGTS e certidões são opcionais desde a task 57: aparecem, mas não contam (`Exigencias.ts:73-78`);
3. **nenhuma trava exige documento aprovado.** A sinalização, o aceite e o envio contam o que chegou e ninguém
   devolveu (`AGUARDANDO_REVISAO` ou `APROVADO`, `Exigencias.ts:94-97`), e a análise de crédito não confere
   documento nenhum (`RegistrarAnaliseDeCredito.ts`). O processo anda com documento que o correspondente nunca abriu.

## Decisões (Cauet, 19/10)

1. **Primeira leva:** documento de identidade, comprovante de residência; quem tem carteira assinada, dois
   contracheques; quem tem renda informal, o extrato bancário, que sai da segunda leva.
2. **Segunda leva:** a certidão do estado civil e, de quem tem carteira assinada, o extrato do FGTS. Quem só tem
   carteira assinada não manda extrato bancário.
3. **O correspondente deve aprovar todos os documentos.** A primeira leva aprovada destrava a análise de crédito; as
   duas aprovadas destravam o envio ao banco.
4. O corretor anexa qualquer documento a qualquer hora, como hoje. O que já chegou conta quando a leva é cobrada.

**Decididas nesta spec, sem pergunta, para não travar** (conferir com a Jhulyenne as marcadas com ❓):

- ❓ **Quantidades:** as de hoje, dois contracheques e um extrato. Um arquivo de extrato pode trazer vários meses.
- ❓ **União estável pede a certidão de nascimento:** o estado civil legal segue solteiro. A declaração de união
  estável, quando o banco pedir, vai como documento personalizado (task 89).
- **Casado, divorciado e viúvo pedem `CERTIDAO_ESTADO_CIVIL`** (casamento, com a averbação do divórcio ou o óbito).
  O rótulo "Certidão de estado civil" fica.
- **"Todos os documentos" são os das levas.** O documento personalizado e a carteira de trabalho seguem fora da
  trava, como hoje (o diálogo do personalizado já diz "não trava o envio ao banco").
- **A sinalização segue contando o que chegou.** Quem aprova é o correspondente, e ele só recebe o processo
  depois da sinalização.
- **A trava da análise vale para qualquer resultado** (aprovado, recusado, condicionado) e para quem registra
  (correspondente ou Gerente). Só o correspondente aprova documento (`AprovarDocumento`, `papeis`).
- **Sem estado civil, a segunda leva não pede certidão, e o envio ao banco recusa** com
  `ESTADO_CIVIL_NAO_DECLARADO`. Muitos clientes estão sem: os de antes da task 57, os que entraram pelo app
  (`VerificarCodigo.ts:190`), os que vieram de lead (`CadastrarLeadPeloHub.ts:98`, `VincularLeadAoCliente.ts:234`).
  Nada edita o estado civil depois do cadastro. Por isso a B09 ganha o **"Declarar estado civil"**, no espelho do
  "Declarar renda".
- **A entrada do app pede o extrato do informal** (revisto em 20/10, no merge da `main`). A spec dizia que a entrada
  não mudava e que o extrato do autônomo chegava pelo corretor. A `main` já tinha se preparado para o contrário (o
  Gabriel, sobre a #297): a renda da entrada é a primeira leva menos o que tem passo próprio (`rendaDaEntrada`), e o
  `GET /jornada` diz o que falta por tipo (`faltamDaRenda`). A #306 desenhou a 05D, que pede **um** extrato. Com a
  regra desta task, o informal manda o extrato pela entrada e só vai à análise com ele, e "as duas" manda os dois
  contracheques e o extrato. A 31 lê a segunda leva: a assinatura nova de `exigencias` **não compila** do jeito antigo, de
  propósito, para a certidão não sumir em silêncio da lista do app. Como a #291 entrou na `main` antes desta task, a
  branch passa o estado civil ao `DocumentosNoApp` (`ListarMeusDocumentos` e `IniciarEnvioDaLeva`): o app mostra a
  certidão e o FGTS na segunda leva. O extrato do informal, agora da primeira, chega pela entrada; no "Meus
  documentos" ele só aparece se for devolvido.

## A regra

| Leva | Todo cliente | Carteira assinada (`FORMAL`, `FORMAL_E_INFORMAL`) | Renda informal (`INFORMAL`, `FORMAL_E_INFORMAL`) |
|---|---|---|---|
| Primeira | `RG_CPF` ×1, `COMPROVANTE_RESIDENCIA` ×1 | `CONTRACHEQUE` ×2 | `EXTRATO_BANCARIO` ×1 |
| Segunda | a certidão do estado civil ×1 | `FGTS` ×1 | — |

| Estado civil | Certidão |
|---|---|
| `SOLTEIRO`, `UNIAO_ESTAVEL` | `CERTIDAO_NASCIMENTO` |
| `CASADO`, `DIVORCIADO`, `VIUVO` | `CERTIDAO_ESTADO_CIVIL` |
| não declarado | nenhuma; o envio recusa com `ESTADO_CIVIL_NAO_DECLARADO` |

Sem renda declarada, a primeira leva sai só com identidade e residência, e quem chama recusa com
`RENDA_NAO_DECLARADA`, como hoje. Nenhum tipo pertence às duas levas. Fora da regra: carteira de trabalho
(opcional: aparece, não conta, se anexa), imposto de renda e comprovante de renda genérico (recusados no anexo).

## API

**`documento/objects/Exigencias.ts`**

- `PerfilDoCliente = { renda: TipoRenda | null; estadoCivil: EstadoCivil | null }`.
- `exigencias(leva, perfil)` no lugar de `exigencias(leva, renda)`.
- `levaDo`: o extrato vai para a primeira; FGTS e as duas certidões, para a segunda.
- Opcional fica só a carteira de trabalho.
- `oQueFaltaAprovar(exigidas, documentos, negociacaoId)`: o mesmo recorte de `oQueFalta` (a negociação e o
  onboarding), contando só `APROVADO`.
- `segundaLevaCompleta(perfil, documentos, negociacaoId)`.
- `documentosDeRendaNaEntrada` sai da primeira leva (`rendaDaEntrada`): formal 2, informal 1, as duas 3, sem renda
  0. O máximo da entrada (`MAXIMO_DE_DOCUMENTOS_NA_ENTRADA`, o teto do `restore` da `Jornada`) vai de 2 para 3.
  Os comentários que dizem "o extrato é da segunda leva" mudam (`Exigencias.ts`, `EnviarDocumentoDoOnboarding.ts`,
  `schema/documento.ts`).

**`documento/objects/Checklist.ts`**

- `checklistDoCliente` recebe o estado civil.
- `foraDasVagas`: a devolução em aberto aparece fora das vagas quando **o anexo aceita o tipo e o checklist não
  tem vaga dele**, no lugar de "quando o tipo é opcional". É a regra da review da #174 generalizada: o FGTS do
  informal e a certidão que não é a do estado civil continuam com a linha "Corrigir", e a tarefa da fila do dia
  não leva a uma B09 sem a linha. A devolução de um tipo que tem vaga segue mostrada pela vaga.

**As travas** (a ordem é a da recusa: perfil, falta anexar, falta aprovar)

| Usecase | Etapa | Recusa |
|---|---|---|
| `RegistrarAnaliseDeCredito` | `DOCUMENTOS_RECEBIDOS` | `RENDA_NAO_DECLARADA`; `DOCUMENTACAO_INCOMPLETA` (primeira leva); **`DOCUMENTOS_NAO_APROVADOS`** (primeira leva) |
| `RegistrarAceiteDaSimulacao` | `SIMULACAO` | as de hoje e **`DOCUMENTOS_NAO_APROVADOS`** (primeira leva) |
| `RegistrarEnvioACaixa` | `AGUARDANDO_ASSINATURA` | **`ESTADO_CIVIL_NAO_DECLARADO`**; `SEGUNDA_LEVA_INCOMPLETA`; `DOCUMENTACAO_INCOMPLETA` (primeira leva); **`DOCUMENTOS_NAO_APROVADOS`** (as duas) |
| `SinalizarDocumentacaoAnexada` | — | as de hoje; muda só a chamada de `exigencias` |

- Fora da etapa, quem responde é a entidade, com a transição inválida, como nas travas de hoje.
- `RegistrarAnaliseDeCredito` passa a receber `ClienteRepository` e `DocumentoRepository`, com o `biome-ignore`
  do `useImportType`.
- Os códigos novos entram em `financiamento/errors` e no mapa `opcoes` de `financiamento/handlers/internal.ts`
  (409), que cobre `/analise-de-credito`, `/aceite` e `/envio`. `DOCUMENTOS_NAO_APROVADOS` leva `faltam` nos
  `details` internos, como os outros: o site não lê `details` (só `publicDetails` sai na resposta).
- O documento aprovado não volta atrás (`Documento.ts:60`): a trava de aprovação não tem corrida com a revisão.

**Estado civil**

- `DeclararEstadoCivil` (`cliente/usecases`), espelho do `DeclararRenda`: só o corretor da carteira, fora dela
  `CLIENTE_NAO_ENCONTRADO`, audita `declarar_estado_civil` com `{ de, para }` (`Cliente.declararEstadoCivil` já
  devolve os dois).
- `PUT /clientes/:id/estado-civil { estadoCivil }`, ao lado do `/renda`.
- A ação entra no catálogo da auditoria (`shared/auditoria/acoes.ts`) e na leitura do site
  (`lib/hub/leituraDaAuditoria.ts`).
- A leitura da B09 devolve o estado civil do cliente.

**Leituras que repetem a regra**

- `DrizzleLeiturasDoCorretor.ts`: a tabela `EXIGENCIAS_POR_RENDA` da carteira ganha o estado civil (renda × estado
  civil, os dois podendo ser nulos), e `documentacaoQueFalta` passa o perfil.
- `DrizzleLeiturasDasAbas.ts`: a contagem da aba Documentos passa o estado civil ao `checklistDoCliente`.
- `DrizzleLeiturasDoCorrespondente.ts`: `VAGAS_POR_TIPO` (só o contracheque tem mais de uma vaga).

**Sem migration.** Os tipos de documento e a coluna `estado_civil` já existem.

## Site

- **Mensagens** (o site traduz pelo código):
  - `lib/hub/analiseDeCredito.ts`: `DOCUMENTACAO_INCOMPLETA`, `RENDA_NAO_DECLARADA` e `DOCUMENTOS_NAO_APROVADOS`, que
    hoje caem no "Tente de novo". A mensagem serve à C02 e ao Gerente: "Os documentos da primeira leva ainda não
    foram aprovados pelo correspondente. Veja a aba Documentos."
  - `lib/hub/errosDaNegociacao.ts`: `DOCUMENTOS_NAO_APROVADOS` no aceite.
  - `lib/hub/envioAoBanco.ts`: `ESTADO_CIVIL_NAO_DECLARADO`, `DOCUMENTACAO_INCOMPLETA` e `DOCUMENTOS_NAO_APROVADOS`,
    que fecham o diálogo como `SEGUNDA_LEVA_INCOMPLETA` (nada no diálogo os resolve).
- **Textos da regra:** `rendaDeclarada.ts` (`textoDaPrimeiraLeva`: o informal pede o extrato na primeira leva) e
  os comentários de `estadoCivil.ts` e `NovoCliente.tsx` que dizem que a certidão é opcional.
- **B09:** o painel "Estado civil do cliente", embaixo do da renda, com "Declarar estado civil" ou "Trocar", e o
  diálogo com as cinco opções. Sem estado civil: "A segunda leva pede a certidão do estado civil: declare para o
  sistema saber qual." Na visão do Gerente, só leitura, como a renda.
- A lista da B09 já vem das levas da API (`achatarLevas`): a certidão e o FGTS aparecem sozinhos.

## Testes

- **API, antes da implementação:** `Exigencias.test.ts` (a tabela inteira, renda × estado civil; `levaDo`;
  `aceitaAnexo`; `oQueFaltaAprovar`), `Checklist.test.ts` (a devolução do FGTS do informal e da certidão que não é a
  do estado civil), os três usecases das travas (cada recusa nova, a ordem, e o caminho feliz com tudo aprovado),
  `DeclararEstadoCivil` e a rota, as leituras (carteira, abas, correspondente).
- **Os auxiliares de `tests/support/financiamento.ts`:** a primeira leva aprovada para quem passa da análise, o
  cliente com estado civil, e a segunda leva aprovada para quem chega ao envio.
- **Percursos contra a API de verdade:** os dois anexam e aprovam a segunda leva antes do envio (o cliente é
  solteiro com carteira assinada: certidão de nascimento e FGTS), e o `README-percurso.md` conta os passos novos.
  Hoje os dois quebram no envio.
- **Site:** as mensagens novas, `rendaDeclarada`, o painel e o diálogo do estado civil, e o e2e mockado da
  declaração.

## Produção e dado velho

- Processo que já passou da análise ou do aceite não é conferido de novo.
- Processo em `AGUARDANDO_ASSINATURA` passa a pedir a certidão e o FGTS aprovados, e o estado civil, no envio.
  Hoje só há dado de teste.
- O cliente sem estado civil tem a declaração na B09.

## Fora do escopo

- **A C02 dizer, antes do clique, quantos documentos esperam a revisão.** A recusa explica, e a aba Documentos
  mostra "Em revisão". Fica como próxima melhoria.
- **As telas do app para o extrato** (a 05D e a 05F "sem carteira" da #306): a API já pede e recebe o extrato, e o
  app ainda não tem as telas de renda. Ficam com a task 29, do Gabriel.
- **O nó do painel de estado civil no `dw-hub.pen`.** O Gabriel aprova o desenho; as stories com
  `parameters.fidelity` da B09 não ganham o painel até o nó existir.
- **`seed-demo-correspondente.ts`**, que já recusa hoje por renda não declarada.
