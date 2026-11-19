# Task 29, frente 4 — identidade, pré-aprovação e conta no app

Data: 19/10/2026. Task: [29 · App do cliente · Onboarding até criar a conta](https://app.clickup.com/t/86e34a903).
Segue a frente 3 (`2026-10-16-task-29-app-do-cliente-design.md`). Esta é a última frente: a 29 fecha com ela.

## Por que

O app entra pelo CPF e mostra os imóveis, mas para na 04A. Na `Jornada` (`jornada/entities/Jornada.ts`), daí em
diante, só `registrarDocumentoDeRenda()` tem quem chame em produção: ninguém leva a jornada ao documento de identidade,
ao rosto, à renda, à análise, à pré-aprovação ou à conta. O cliente também não consegue declarar a renda (o
`DeclararRenda` é só do corretor, `PUT /clientes/:id/renda`), e o `/documentos/onboarding` só aceita contracheque.
Esta frente liga esse caminho, da 04A à conta criada.

## Decisões (Gabriel, 19/10)

1. **Identidade pelo fluxo hospedado da Didit (didit.me), atrás de uma porta.**
   - **A porta:** `ProvaDeVidaProvider` com `configurado`, um Mock (cenário por variável) e um NaoConfigurada, no
     padrão de `shared/credito` e `shared/push`. O adaptador real é o `DiditProvaDeVidaProvider`.
   - **O fluxo:** a Didit captura o documento, faz a prova de vida passiva e compara o rosto com o documento, numa
     sessão de workflow que o nosso servidor cria.
   - **Por que o hospedado:** é grátis no volume da DW (500 por recurso por mês) e protege melhor contra foto pronta,
     porque a captura fica com eles.
   - **Sem as variáveis da Didit**, produção fica como hoje: explorar com a faixa "Em breve".
2. **A 29 fecha com esta frente.**
3. **A pré-aprovação sai da revisão da primeira leva no Hub.** Com todos os documentos aprovados, vira `APROVADA`.
   Com algum devolvido, vira `PENDENTE`, e o cliente reenvia pelo app. `RECUSADA` é ação explícita do corretor ou
   do Gerente.
4. **Cliente não aprovado não negocia.** Ele vê os imóveis e registra interesse, mas a negociação não começa.
   - Vale para o cliente do app (`cliente.origem = 'APP'`) com a jornada antes de `APROVADA`, `CONTA_LIBERADA` ou
     `CONTA_CRIADA`.
   - Amplia `negociacao/objects/exigirCreditoLiberado.ts`, que hoje só barra `BLOQUEADO_CORRETOR`.
   - O cliente cadastrado pelo Hub segue como hoje. O interesse nunca é barrado.
5. **Primeira leva completa no app:**
   - o documento de identidade, que a Didit captura e vira o `RG_CPF`;
   - os contracheques (2, para formal e para as duas rendas);
   - o comprovante de residência.
6. **Conta sem senha.** A 05K confirma nome e WhatsApp e chama `contaCriada()`. Saem senha, Login e Recuperar senha.
7. **Desenho primeiro.** As telas que mudam entram no pen com o ok do Gabriel antes do código delas (como a PR B da
   frente 3).
8. **Termos novos.** Biometria é dado sensível (LGPD, art. 11), e a versão `2026-10` não fala de rosto. Entra uma
   versão nova de `TERMOS_VIGENTES` com o texto da biometria e da Didit. A DW aprova o texto antes de ligar em
   produção.

## Decidido nesta spec

Pontos que as decisões acima não fecham. Cada um tem o motivo e o custo, se estiver errado.

- **R1. Quem revisa a pré-aprovação é o corretor da carteira.**
  - Por quê: o documento do onboarding, sem negociação, só alcança o correspondente pela negociação ativa
    (`AcessoAoDocumento.ts`, `doCorrespondente`). A decisão 4 impede a negociação antes da aprovação, então o
    correspondente nunca chegaria aos documentos. O Gerente só lê documento (decisão 11 do Hub). Sobra o corretor,
    que é quem fala com o cliente.
  - Custo: `APROVADO` é estado final do `Documento`, então o correspondente recebe a primeira leva já aprovada pelo
    corretor. Se discordar, pede outro arquivo (documento personalizado), como já pode.
- **R2. A trava da decisão 4 só vale com a Didit configurada.**
  - Por quê: sem ela, nenhum cliente do app passa da 04A. A trava prenderia todo cliente do app sem saída, o que a
    task 85 proíbe.
  - Custo: entre ligar o app e configurar a Didit, o cliente do app negocia como hoje.
- **R3. O cliente recusado tem saída.** O Gerente libera depois da conversa (`RECUSADA → CONTA_LIBERADA`), como a 05J
  promete ("a conta fica disponível depois dessa conversa").
  - Custo: uma transição a mais, que só o Gerente alcança.
- **R4. O documento de identidade devolvido refaz a verificação da Didit.**
  - Por quê: o rosto foi comparado com aquele documento. Aceitar outro sem nova comparação abriria a troca de
    documento depois do rosto.
  - Como fica: a jornada volta a `PODE_CONTINUAR`. A renda e os outros documentos ficam valendo.
  - Custo: o cliente refaz documento e rosto, e uma sessão a mais sai da cota.
- **R5. O comprovante de residência não tem conferência de validade pela API.**
  - Por quê: a data de emissão no `Documento` nunca foi feita. A spec de 28/09 (`2026-09-28-documentos-em-duas-levas`,
    "Fora do escopo") deixou essa conferência com quem revisa. A 05E diz ao cliente "dos últimos três meses", e o
    corretor devolve o que estiver vencido.
  - Custo: comprovante velho só é barrado por uma pessoa.
- **R6. Consentimento específico do rosto na 04A.** O art. 11 da LGPD pede consentimento "específico e destacado"
  para dado sensível, e o art. 33 (inciso VIII) pede o mesmo para mandar dado para fora do país. A 04A ganha uma
  linha de aceite do rosto, que vai para a API com a versão dos termos. Os termos gerais da 03 não bastam.
- **R7. O e-mail avisa o resultado da pré-aprovação.** A 05G promete "a gente avisa". O push é da task 31, e o
  e-mail já existe (Resend).
- **R8. O CPF vai para a Didit como o número esperado do documento** (`expected_details.identification_number`).
  - Por quê: sem isso, alguém passaria com o próprio documento e o próprio rosto no CPF de outra pessoa. A CNH e o RG
    novo trazem o CPF, e a Didit confere.
  - Custo: o CPF passa a ser processado pela Didit, e os termos dizem isso. Um RG antigo sem o CPF impresso pode
    cair em recusa; a saída é a corretora, e o ajuste da regra no workflow.
- **R9. O `RG_CPF` é um PDF só, com frente e verso.**
  - Por quê: a Didit devolve a frente e o verso em imagens separadas, e a primeira leva conta um documento de
    identidade.
  - Como fica: a API monta o PDF com o `pdf-lib`, que o projeto já usa no `PdfLibCarimbador`.
  - Custo: o revisor vê um arquivo de duas páginas em vez de duas fotos.

## A identidade pela Didit

> **Substituída em 17/11:** a Didit ficou paga e saiu. A identidade agora é conferida no celular: ver
> `2026-11-17-task-29-identidade-no-celular-design.md`.

Conferido em 19/10 na documentação oficial (docs.didit.me). Todas as chamadas vão a
`https://verification.didit.me/v3/`, com a chave no cabeçalho `x-api-key`, e só do nosso servidor.

**O workflow** é criado pelo Gabriel no console da Didit, com três etapas:
- **ID Verification:** documento brasileiro, RG ou CNH;
- **Passive Liveness;**
- **Face Match 1:1:** o rosto da prova de vida contra o retrato do documento.

A decisão é automática, sem revisão manual. Os limiares ficam no workflow, nos padrões da Didit (prova de vida e
rosto recusam com score até 30). Se a auditoria mostrar recusa demais ou de menos, o ajuste é no console, sem
código. O id do workflow vai para `DIDIT_WORKFLOW_ID`.

**1. Abrir a sessão: `POST /v3/session/`**
- **O que mandamos:**
  - `workflow_id`;
  - `vendor_data`: o id do cliente, nunca o CPF;
  - `language: "pt-BR"` (errata da revisão da #300: `"pt"` abre o português genérico, e o cliente é do Brasil);
  - `expected_details: { identification_number: <CPF>, id_country: "BRA" }` (R8).
- **A resposta:** `session_id`, `session_token` e `url`, com o `status` em `Not Started`. O `url` leva o token: é
  segredo e não vai para log.
- **Repetição:** a Didit devolve a mesma sessão enquanto houver uma inacabada com o mesmo `vendor_data`. Abrir de
  novo não gasta cota.
- **Erros:**
  - 400 quando falta crédito ou o pedido é inválido;
  - 401/403 quando a chave está errada;
  - 429 acima de 600 chamadas por minuto.
  - Tudo isso vira 503 `PROVA_DE_VIDA_INDISPONIVEL` para o app.

**2. O cliente faz a verificação nas telas da Didit.** O app abre o `url` com o SDK web (`@didit-protocol/sdk-web`,
`DiditSdk.shared.startVerification({ url })`, em modal). O `DiditSdk.shared.onComplete` avisa `completed`,
`cancelled` ou `failed`. A Didit diz para não decidir nada pelo resultado do cliente: o app só passa para a tela de
espera.

**3. A decisão chega por dois caminhos, e a API trata os dois do mesmo jeito.**
- **Webhook:** `POST /webhooks/didit`, sem `portaDoApp`.
  - **Conferência da assinatura:**
    - pelo `X-Signature`, o HMAC-SHA256 do corpo cru com `DIDIT_WEBHOOK_SECRET`, comparado em tempo constante;
    - o `X-Timestamp` tem de estar a no máximo 300 s do relógio;
    - a rota lê o corpo cru antes de qualquer parse. Por isso não usa o `Handler` do JSON.
  - **Duplicados:** o `event_id` se repete nas novas tentativas da Didit, então o mesmo evento não é tratado duas vezes.
  - **Resposta:** 2xx rápido. A Didit tenta de novo duas vezes, perto de 1 e de 5 minutos depois.
  - **O corpo não é confiável:** com a assinatura válida, a API **busca a decisão** pela API (passo seguinte), em vez
    de ler o `decision` do corpo.
- **Consulta:** `GET /v3/session/{session_id}/decision/`, com a chave com a permissão `read:sessions`.
  - O app consulta a nossa `GET /identidade/sessao` a cada 3 s na tela de espera.
  - Se a sessão não tiver decisão gravada, a API pergunta à Didit, no máximo uma vez a cada 5 s por sessão.
  - Assim o resultado não depende só do webhook.

**4. O que a API faz com a decisão:**

| `status` da sessão | O que a API faz |
|---|---|
| `Approved` | Baixa `front_image` e `back_image` de `id_verifications[0]` e grava o `RG_CPF` (R9), com origem `APP`. Na mesma transação: `documentoEnviado()` e `faceConfirmada()`. |
| `Declined` ou `In Review` | `documentoEnviado()` e `faceFalhou()`. Nenhuma imagem é guardada. O `In Review` não deveria aparecer, porque o workflow decide sozinho; se aparecer, conta como recusa, e o cliente tenta de novo ou fala com a corretora. |
| `Expired`, `Kyc Expired` ou `Abandoned` | Nada muda na jornada. O cliente abre outra sessão pela 04A. |
| `Not Started`, `In Progress`, `Awaiting User` ou `Resubmitted` | Ainda não acabou: a tela de espera continua. |

Sobre as imagens do `Approved`: são links pré-assinados de vida curta, então a API baixa na hora, sem guardar o link.

Quando a decisão é final:
- **O que a auditoria e a `prova_de_vida` guardam:** os `status` de `id_verifications`, `liveness_checks` e
  `face_matches`, os `score` e os códigos de `warnings[].risk`.
- **O que nunca guardam:** imagem nenhuma.
- **Para o app:** o resultado vira `CONFIRMADO`, `ROSTO_NAO_CONFIRMADO` (recusa na prova de vida ou na comparação) ou
  `DOCUMENTO_NAO_CONFIRMADO` (recusa no documento). Cada um vai para uma variante da 04H. O texto não conta que a
  Didit viu um ataque.

**5. Apagar na Didit: `DELETE /v3/session/{session_id}/delete/`**, com a permissão `delete:sessions`, **e o User do
cliente: `POST /v3/users/delete/`** com o `vendor_data` (errata da revisão da #300; qualquer chave ativa da aplicação
pode chamar).
- **Quando:** logo depois de gravar a decisão e, no `Approved`, a cópia do documento.
- **O que some:** a sessão, as imagens do documento, a selfie, o vídeo da prova de vida e a assinatura do rosto
  (`retain_face_embeddings: false`, seja qual for a política do console).
- **O User:** a exclusão da sessão não o leva, e ele guarda o nome e a data de nascimento lidos do documento. Por isso
  sai junto. A sessão só conta como apagada depois dos dois; os dois são seguros de repetir.
- **Se a Didit responder 503:** a sessão (ou o User) continua lá. A `prova_de_vida` guarda `apagada_na_didit_em` nulo,
  e a rotina diária (`/rotinas/diaria`) tenta os dois de novo.
- **Rede de segurança:** o Gabriel põe a retenção da conta em 1 mês no console (o mínimo; o padrão é ilimitado).
- **O que fica conosco:** só o `RG_CPF`, que é documento e fica guardado, como manda a spec de arquitetura
  ("Retenção"). A selfie nunca passa pelo nosso servidor.

**Limites, antes de abrir sessão, para proteger a cota grátis:**
- `SESSOES_DE_IDENTIDADE_POR_DIA = 5` por cliente, nas últimas 24 horas, contadas na `prova_de_vida`. A sessão
  inacabada que a Didit devolve de novo não conta duas vezes.
- Por IP: `criarRateLimit({ limite: 20 })` na `POST /identidade/sessao`, com a janela padrão do `RateLimit`.
- Passou de qualquer um dos dois: 429 `PROVA_DE_VIDA_EM_EXCESSO`, sem chamar a Didit. A 04H mostra só "Falar com
  minha corretora".

**Preço** (página de preços da documentação, válida até 01/11/2026, quando a Didit anuncia mudança):

| Recurso | Grátis por mês | Depois |
|---|---|---|
| ID Verification | 500 | US$ 0,15 |
| Passive Liveness | 500 | US$ 0,10 |
| Face Match 1:1 | 500 | US$ 0,05 |

- A cota é por recurso e por organização.
- Só se paga o recurso que terminou.
- Não pede cartão para começar.
- O limite da Didit é de 600 chamadas por minuto na criação de sessão.

**Onde a Didit processa:** "By default, all data is processed and stored in the EU on AWS infrastructure". A Didit é
da Espanha, diz cumprir a GDPR e atua como operadora (a DW é a controladora). A prova de vida tem iBeta nível 1 (ISO
30107-3).

**Alternativa descartada: as APIs avulsas** (`POST /v3/passive-liveness/` e `POST /v3/face-match/`, com as telas
nossas e a selfie passando pelo nosso servidor).
- Custo: US$ 0,05 + US$ 0,05 por tentativa desde a primeira, sem cota grátis ("Standalone APIs … do not include the
  free workflow tier"). A página pública fala em US$ 0,10 para a prova de vida.
- Segurança: a captura no nosso app deixa passar foto pronta injetada.
- Volta a ser opção só se o fluxo hospedado não funcionar no APK.

## API

**Porta (`shared/provaDeVida/`)**
- `ProvaDeVidaProvider` com:
  - `configurado: boolean`;
  - `abrirSessao({ clienteId, cpf }) → { sessaoId, url }`;
  - `decisao(sessaoId) → Decisao | null`. O `null` é sessão ainda não acabada;
  - `baixarDocumento(decisao) → { frente, verso | null }`;
  - `apagarSessao(sessaoId)`;
  - `conferirAviso(corpoCru, cabecalhos) → { sessaoId, eventoId } | null`.
- `ProvaDeVidaNaoConfigurada`, quando `configurado` é falso.
- `MockProvaDeVidaProvider`:
  - `abrirSessao` devolve um `url` `mock:`;
  - a decisão sai de `PROVA_DE_VIDA_CENARIO`: `APROVADA` (o padrão), `ROSTO_RECUSADO`, `DOCUMENTO_RECUSADO`,
    `EXPIRADA` ou `INDISPONIVEL`;
  - o documento é uma imagem fixa de teste.
- `DiditProvaDeVidaProvider`, configurado quando há `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID` e `DIDIT_WEBHOOK_SECRET`.
- No registry: o real usa a Didit se as três existirem e o NaoConfigurada se não; o mock e o de integração usam o
  Mock.

**Rotas do app**, todas atrás do `portaDoApp`:

| Rota | O que faz |
|---|---|
| `POST /identidade/sessao` | `{ consentimento: { versao } }`. Detalhes abaixo. |
| `GET /identidade/sessao` | `{ situacao: AGUARDANDO \| CONFIRMADO \| ROSTO_NAO_CONFIRMADO \| DOCUMENTO_NAO_CONFIRMADO \| EXPIRADA }` da última sessão do cliente. Com `AGUARDANDO`, consulta a Didit (passo 3). |
| `POST /documentos/onboarding` | Ganha `tipo`: `CONTRACHEQUE` (o padrão, como hoje) ou `COMPROVANTE_RESIDENCIA`. O comprovante só entra em `TIPO_RENDA_ESCOLHIDO` ou `DOCUMENTOS_PENDENTES`. O `RG_CPF` não entra por aqui: vem da Didit. |
| `POST /documentos/onboarding/:id/confirmar` | `CONTRACHEQUE` segue em `registrarDocumentoDeRenda()`. `COMPROVANTE_RESIDENCIA` só registra. |
| `POST /jornada/renda` | `{ tipo, valorMensalCentavos? }`. O cliente declara a renda. Detalhes abaixo. |
| `POST /jornada/analise` | `enviarParaAnalise()`. Sem a lista completa dá 409 `DOCUMENTOS_INCOMPLETOS`. |
| `POST /jornada/conta` | `{ nome, whatsapp }`. Grava no cliente e chama `contaCriada()`. |

Detalhes de `POST /identidade/sessao`:
- **Quando:** só em `PODE_CONTINUAR` ou `FACE_FALHOU`.
- **Consentimento:** a versão tem de ser a vigente; senão, 422 `TERMOS_DESATUALIZADOS`.
- **Ordem:** os limites vêm antes de abrir a sessão na Didit. A resposta é `{ url, provedor: 'DIDIT' | 'MOCK' }`.
- **Sem a Didit configurada:** 404.
- **Erros:** 429 `PROVA_DE_VIDA_EM_EXCESSO` e 503 `PROVA_DE_VIDA_INDISPONIVEL`.

Detalhes de `POST /jornada/renda`:
- Grava a renda com `Cliente.declararRenda` e chama `rendaInformada()` na mesma transação.
- Antes da análise, aceita trocar a renda; a jornada só muda de estado saindo de `IDENTIDADE_CONFIRMADA`.

**Rota só de teste:** `POST /identidade/sessao/simulacao`.
- Registrada só no registry de integração, como o leitor de código da frente 3.
- O e2e e o app em dev, com `provedor: 'MOCK'`, decidem a sessão por ela.

**Jornada**
- **Transições novas:**
  - `FACE_FALHOU → DOCUMENTO_ENVIADO`: nova sessão depois de uma recusa;
  - `EM_ANALISE → PODE_CONTINUAR`: R4;
  - `RECUSADA → APROVADA`: R3.
- **Decisão final da Didit:** o usecase chama `documentoEnviado()` e, em seguida, `faceConfirmada()` ou
  `faceFalhou()`, e salva uma vez. `DOCUMENTO_ENVIADO` não fica parado: se aparecer de uma rodada antiga, a
  `telaAtual` manda à 04A.
- **`rendaInformada(renda)`:** passa direto a `DOCUMENTOS_PENDENTES` quando os contracheques já estão contados. Isso
  vale para o informal (0, como hoje) e para quem volta pela R4.
- **`enviarParaAnalise(renda, { comprovante })`:** exige os contracheques da renda e o comprovante.
- **`preAprovacaoPendente(contrachequesDevolvidos)`:** desconta da contagem só os contracheques devolvidos. O
  comprovante devolvido não desconta nada.
- **Métodos novos:**
  - `identidadeDevolvida(contrachequesDevolvidos)`: R4, com o mesmo desconto;
  - `liberadaDepoisDaRecusa()`: R3, transição dupla até `CONTA_LIBERADA`, salva uma vez.
- **`CLAUDE.md`:** o "Estados de passagem" passa a citar `liberadaDepoisDaRecusa()` e a sequência da decisão da Didit.
- **`telaAtual()`:**
  - `TIPO_RENDA_ESCOLHIDO` e `DOCUMENTOS_PENDENTES` mostram a 05C. Os sub-passos 05C → 05E → 05F são do app, pelos
    campos do `GET /jornada`.
  - Sai a regra "lista completa → explorar" da frente 2: agora o cliente ainda tem o comprovante e o envio para fazer.
  - `RECUSADA` vai ao explorar (task 85: nunca uma tela de espera).

**`GET /jornada`**
- **Campos novos:**
  - `comprovanteEnviado: boolean`: há comprovante confirmado que não foi devolvido;
  - `devolvidos: { tipo, motivo }[]`: os documentos devolvidos na pré-aprovação que ainda não foram reenviados.
- **Sem a Didit configurada:** `PODE_CONTINUAR`, `DOCUMENTO_ENVIADO` e `FACE_FALHOU` têm `telaAtual = EXPLORAR`. O
  `estado` diz ao app qual faixa mostrar, como a task 85 já faz.

**Pré-aprovação no Hub (R1, decisão 3)**

Rotas internas:

| Rota | Quem | O que faz |
|---|---|---|
| `GET /pre-aprovacoes` | corretor (a carteira dele) e Gerente (todos) | Clientes do app com a jornada em `EM_ANALISE` e os documentos da primeira leva. |
| `POST /pre-aprovacoes/documentos/:id/aprovar` | corretor da carteira | Aprova o documento. |
| `POST /pre-aprovacoes/documentos/:id/devolver` | corretor da carteira | Devolve o documento, com motivo. |
| `POST /pre-aprovacoes/:clienteId/recusa` | corretor da carteira ou Gerente | `{ motivo }`, com a jornada em `EM_ANALISE`; chama `preAprovacaoRecusada()`. |
| `POST /pre-aprovacoes/:clienteId/liberacao` | Gerente | `{ motivo }`, chama `liberadaDepoisDaRecusa()`. |

Aprovar e devolver:
- valem só para documento sem negociação, com origem `APP`, de cliente da carteira com a jornada em `EM_ANALISE`;
- usam o `Documento.aprovar` e o `Documento.devolver` que já existem;
- na mesma transação, montam o conjunto vigente da primeira leva: para cada tipo exigido (1 `RG_CPF`, os
  contracheques da renda e 1 comprovante), os documentos mais recentes do app que estão aguardando revisão ou
  aprovados, até a quantidade pedida. Reaproveitam o `Checklist` da primeira leva se ele já der essa conta;
- a jornada só muda quando nenhum documento do conjunto está aguardando revisão. Assim o corretor revisa todos antes:
  - faltou algum tipo porque foi devolvido e é `RG_CPF`: `identidadeDevolvida(contrachequesDevolvidos)`;
  - faltou algum tipo por outra devolução: `preAprovacaoPendente(contrachequesDevolvidos)`;
  - o conjunto está completo e todo aprovado: `preAprovacaoAprovada()`.

Os dois resultados mandam o e-mail da R7. As rotas do correspondente (`AprovarDocumento`, `DevolverDocumento`) não
mudam.

**A trava da negociação (decisão 4, R2)**

`exigirCreditoLiberado` passa a recusar também o cliente do app que ainda não foi aprovado:
- **Quando recusa:** `cliente.origem = 'APP'`, a jornada fora de `APROVADA`, `CONTA_LIBERADA` e `CONTA_CRIADA`, e a
  Didit configurada.
- **Com qual erro:** o mesmo `CREDITO_NAO_LIBERADO` de hoje.
- **O que mais mudam:**
  - as leituras do Hub que desligam "Iniciar negociação" (`DrizzleLeiturasDoCorretor`, `DrizzleLeiturasDoHub`)
    seguem a mesma regra;
  - o `RegistrarInteresse` não muda.

**Migration (aditiva):** tabela `prova_de_vida`, uma linha por sessão da Didit e sem imagem nenhuma.
- **Colunas:**
  - `id`, `cliente_id`, `sessao_didit` (única), `criada_em` e `decidida_em`;
  - `status`, `resultado` e `scores` (jsonb com os `status`, `score` e `risk` de cada etapa);
  - `consentimento_versao`, `ultimo_evento_id` e `apagada_na_didit_em`.
- **Serve a:** contar o limite, guardar a prova do consentimento, não tratar o mesmo evento duas vezes e mostrar o que
  falta apagar.
- **Release:** a PR dela só mescla depois da migration em produção (`scripts/release/manual.ts`). Se o verificador
  segurar, espera o Gabriel.

## Site

Os termos ganham a seção da identidade:
- **o que:** a foto do documento e do rosto, só para confirmar que é você, e o CPF, para conferir com o documento;
- **quem processa:** a Didit, empresa da Espanha, na União Europeia;
- **o que fica guardado:** a Didit apaga tudo logo depois do resultado. A DW guarda a cópia do documento, como os
  outros documentos, e nunca a foto do rosto;
- **o consentimento:** é pedido à parte, na 04A.

A versão muda para `2026-11` (`TERMOS_VIGENTES`). A PR só mescla com o texto aprovado pela DW.

## Pen (`design/dw-aprova-e-hub.pen`)

Com o ok do Gabriel, antes das PRs de tela. As telas que já existem e não estão listadas ficam como estão.

- **04A:** a linha de aceite do rosto (R6), o botão só ativo com o aceite, e o aviso de que a verificação abre numa
  tela da Didit.
- **04B, 04C, 04D e 04F:** saem do fluxo, porque são da Didit. Vão para a área de fora de uso, com as 08–12.
- **04E:** vira a tela de espera nossa: "Estamos confirmando sua identidade".
- **04G:** fica como está.
- **04H:** três variantes:
  - rosto não confirmado;
  - documento não confirmado;
  - tentativas esgotadas (só "Falar com minha corretora").
- **05C:** "Seus dois últimos contracheques".
- **05D:** sai do fluxo (o informal não manda nada na entrada) e vai para a área de fora de uso.
- **05E:** "dos últimos três meses".
- **05F:** o resumo com identidade, contracheques e comprovante.
- **05I:** o documento devolvido e o motivo, vindos da API.
- **05K:** nome e WhatsApp (o e-mail já veio na 04.1) e um botão.
- **Faixas do explorar:** "Estamos analisando seus documentos" (`EM_ANALISE`) e o texto da 05J (`RECUSADA`), que
  abre a 05J.
- **Hub:** o bloco "Pré-aprovação do app" na ficha do cliente, com os documentos, aprovar, devolver e recusar.

**Ordem com a task 31.** O `.pen` é um arquivo só, então os desenhos vão em série: o desta frente primeiro, depois o
da 31.

## O app (`packages/app`)

**A verificação da Didit.** `@didit-protocol/sdk-web`, em modal, no navegador e no APK. O que a documentação da Didit
pede para rodar dentro de um WebView, aplicado ao Capacitor:
- **Câmera:**
  - a permissão `CAMERA` no `AndroidManifest.xml`;
  - o WebView do Capacitor pede a permissão em tempo de execução;
  - a câmera abre sem toque (`mediaPlaybackRequiresUserGesture` falso).
- **User agent:** um user agent móvel genérico, sem a marca de WebView. Vai em `android.overrideUserAgent` do
  `capacitor.config.ts`, com o texto que a Didit indica: `Mozilla/5.0 (Linux; Android 10; Mobile)
  AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36`.
- **CSP:** o `vercel.json` do app ganha `frame-src https://verify.didit.me`. A PR confere no navegador se o SDK pede
  outra origem.
- **A prova é no aparelho:** a documentação da Didit não fala de Capacitor. O APK de teste com a câmera abrindo é
  critério de pronto da PR E.
- **Plano B, se o WebView falhar:** abrir o `url` no navegador do sistema (Custom Tabs, `@capacitor/browser`), com
  volta pelo `callback` da sessão. A Didit sugere um esquema próprio do app (`br.com.dwimoveisjp.app://`) em vez de
  HTTPS.

**Envio de arquivo (nasce aqui, a task 31 reaproveita):**
- `src/lib/envio.ts`: iniciar, enviar à URL assinada e confirmar. Reduz a imagem a 1600 px em JPEG antes de enviar,
  e aceita PDF.
- `src/ui/EnvioDeArquivo.tsx`: câmera ou galeria, progresso e erro.
- Recebe as funções de iniciar e confirmar. Assim a segunda leva da 31 usa o mesmo componente com as rotas dela.

**Fluxo:**
1. 04A (aceite) → `POST /identidade/sessao` → modal da Didit (no Mock, uma tela de simulação só de dev).
2. 04E (espera) consulta `GET /identidade/sessao` a cada 3 s, por até 2 minutos. Depois disso: "ainda estamos
   confirmando, a gente avisa", e a guarda volta à jornada.
3. O resultado:
   - `CONFIRMADO`: 04G (reação local) → 05A;
   - os outros: 04H na variante certa;
   - `EXPIRADA`: de volta à 04A.
4. 05A → 05B (`POST /jornada/renda`) → 05C (contracheques, menos para o informal) → 05E → 05F (`POST
   /jornada/analise`) → 05G (reação local) → explorar com a faixa.
5. Na volta:
   - `devolvidos` com algum item: a 05I primeiro;
   - `CONTA_LIBERADA`: 05H → 05K (`POST /jornada/conta`) → explorar.

**Mapa de telas.** O `FORA_DO_APP_POR_ENQUANTO` de `src/lib/telas.ts` sai. A faixa passa a vir do `estado`:
`PODE_CONTINUAR`, `DOCUMENTO_ENVIADO` e `FACE_FALHOU` com `telaAtual = EXPLORAR` mostram "Em breve"; `EM_ANALISE` e
`RECUSADA` mostram as faixas novas.

**Erros novos no mapa (`src/api/erros.ts`):**
- `PROVA_DE_VIDA_EM_EXCESSO`
- `PROVA_DE_VIDA_INDISPONIVEL`
- `DOCUMENTOS_INCOMPLETOS`
- `TIPO_NAO_EXIGIDO`

**Régua.** Dois grupos novos:
- `app-identidade`: 04A, 04E de espera, 04G e as três 04H;
- `app-preaprovacao`: 05A–05K, as faixas novas e a 05I.

## Entrega

| PR | O que entra | Depende de |
|---|---|---|
| A | Pen: as telas acima e o bloco do Hub. Só mescla com o ok do Gabriel | — |
| B | API identidade: porta, Mock e NaoConfigurada, `/identidade/sessao`, webhook, simulação de teste, limites, migration `prova_de_vida`, transições, `RG_CPF` em PDF, `GET /jornada` sem Didit | — |
| C | API pré-aprovação: renda, comprovante, análise, rotas do Hub, R3, R4, e-mail, trava da negociação, `telaAtual` nova | B |
| D | `DiditProvaDeVidaProvider`: sessão, decisão, documento, exclusão, assinatura do webhook e a nova tentativa de exclusão na rotina diária. Testes com o `fetch` falso, e contra a Didit de verdade só com uma chave de teste (pulado sem ela) | B |
| E | App identidade: SDK da Didit, Capacitor (permissão, user agent), CSP, 04A, espera, 04G, 04H, `app-identidade`, e2e contra o Mock, APK com a câmera | A, B |
| F | App pré-aprovação e conta: envio de arquivo, 05A–05K, faixas, `app-preaprovacao`, e2e até `CONTA_CRIADA` | A, C, E |
| G | Hub: bloco "Pré-aprovação do app", fila do corretor e do Gerente, "Iniciar negociação" desligado pela trava | A, C |
| H | Termos `2026-11` no site e na API (só com o texto aprovado pela DW), README, `BACKLOG.md`, `estado-do-projeto.md` e o passo a passo de ligar | todas |

B e A andam em paralelo. Depois de B, C, D e E andam em paralelo.

## O que toca a task 31

- **O mesmo `.pen`:** o desenho da 31 só começa depois do ok na PR A.
- **O envio de arquivo nasce na PR F.** A segunda leva da 31 usa o mesmo componente; a 31 não cria outro.
- **A barra de baixo (Explorar, Minha compra, Perfil) é da 31.** Esta frente não mexe nela.
- **O cliente com conta criada cai no explorar.** O que ele vê depois disso é da 31.

## Testes

- **API** (`bun test` de dentro de `packages/api`, Postgres na 5437):
  - cada transição nova da `Jornada`, e as que continuam proibidas;
  - **o webhook:**
    - a assinatura errada e o `X-Timestamp` velho dão 401, sem chamar a Didit;
    - o mesmo `event_id` duas vezes muda a jornada uma vez só;
    - a decisão vem da consulta, nunca do corpo;
  - **a decisão:**
    - `Approved` grava um `RG_CPF` em PDF, com origem `APP`, e chega a `IDENTIDADE_CONFIRMADA`;
    - `Declined` chega a `FACE_FALHOU`, sem documento;
    - `Expired` não muda nada;
    - a exclusão na Didit é chamada, e o 503 deixa a linha para a rotina;
  - o `GET /identidade/sessao` sem webhook consulta a Didit, e não mais de uma vez a cada 5 s;
  - o limite de sessões não chama a Didit na sexta;
  - `enviarParaAnalise` sem comprovante dá `DOCUMENTOS_INCOMPLETOS`;
  - **a pré-aprovação:**
    - a jornada não muda enquanto algum documento do conjunto aguarda revisão;
    - devolver o contracheque desconta um, e devolver o comprovante não desconta;
    - o contracheque reenviado entra no conjunto no lugar do devolvido, e o aprovado continua contando;
    - devolver o `RG_CPF` volta a `PODE_CONTINUAR` com a renda e os contracheques mantidos;
    - todos aprovados: `CONTA_LIBERADA`, e o e-mail sai;
  - a trava: o cliente do app não aprovado não negocia, o do Hub negocia, e sem a Didit configurada ninguém muda
    (R2). Contra o Postgres;
  - nenhuma imagem e nenhum `url` de sessão aparecem na auditoria nem no log;
  - o `GET /jornada` sem a Didit mostra o explorar.
- **Adaptador:** a tradução de cada `status` e de cada erro da Didit (400, 401/403, 429, 503 e tempo esgotado), e a
  conta do HMAC com um corpo e um segredo fixos.
- **App** (funções puras): o mapa de faixas por `estado`, a consulta da espera (para no resultado e desiste em 2
  minutos), a redução da imagem e o mapa de erros.
- **Telas:** `bun fidelity --group app-identidade` e `--group app-preaprovacao` saindo com código 0.
- **e2e (Playwright), contra a API local com o Mock:**
  - do CPF à conta criada, com a identidade pela simulação e a aprovação pelas rotas do Hub;
  - o rosto recusado e a nova sessão;
  - um documento devolvido e reenviado.
- **Prova do vermelho:** sem a trava nova, o teste do cliente não aprovado abre negociação.

## O que o Gabriel faz fora do código

Na ordem:
1. Aprovar o desenho da PR A.
2. Levar o texto dos termos `2026-11` à DW.
3. **Criar a conta na Didit** (business.didit.me; não pede cartão).
4. **Criar o workflow** com ID Verification (Brasil, RG e CNH), Passive Liveness e Face Match 1:1, com decisão
   automática.
5. **Configurar a conta:**
   - a retenção da conta em 1 mês;
   - o destino do webhook em `https://dw-aprova-z2lo.onrender.com/webhooks/didit`;
   - a chave da API com as permissões de criar sessão, `read:sessions` e `delete:sessions`.
6. Quando a PR H estiver na `main` com o texto aprovado, pôr no Render:
   - `DIDIT_API_KEY`;
   - `DIDIT_WORKFLOW_ID`;
   - `DIDIT_WEBHOOK_SECRET`: o `secret_shared_key` do destino, que a Didit mostra uma vez só.
   O `PROVA_DE_VIDA_CENARIO` só existe em dev e no e2e.
7. Testar de ponta a ponta em produção com um CPF de teste, no navegador e no APK.
8. Mudar a ClickUp da 29.

## Fora desta frente

- A segunda leva, Minha compra, Notificações, push e Perfil (task 31).
- A data de emissão do comprovante e a conferência dela pela API (R5).
- O SDK nativo Android da Didit. Só entra se o WebView e o plano B falharem.
- Publicação nas lojas.

## Riscos

- **Câmera no APK.** A Didit recomenda o SDK nativo e trata o WebView como alternativa. Se o modal não abrir a câmera
  no Capacitor, vale o plano B (Custom Tabs). Se nem ele servir, o SDK nativo vira uma task à parte.
- **Preço muda em 01/11/2026.** A tabela acima vale até lá. Conferir de novo antes de ligar.
- **RG antigo sem CPF impresso** pode ser recusado pela R8. Saída: a corretora, e o ajuste da regra no workflow.
- **Acima de 500 por mês** cada cliente custa cerca de US$ 0,30. Os créditos são pré-pagos e sem recarga automática;
  sem crédito, a Didit recusa a sessão (400), e o app mostra "não foi possível agora". O Gabriel acompanha o saldo no
  console.

## Pronto quando

- As oito PRs estão na `main`, com os testes acima passando e o vermelho provado.
- O e2e vai do CPF à conta criada contra o Mock.
- O APK de teste abre a câmera no modal da Didit.
- O `DiditProvaDeVidaProvider` passou contra uma chave de teste da Didit.
- Sem as variáveis da Didit, produção mostra o explorar com a faixa, como hoje.
- O `BACKLOG.md` e o `docs/estado-do-projeto.md` registram a 29 como entregue.
