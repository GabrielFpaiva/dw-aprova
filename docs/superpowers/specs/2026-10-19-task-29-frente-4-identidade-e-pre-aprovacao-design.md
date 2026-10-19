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

1. **Prova de vida pela Didit (didit.me), por trás de uma porta.** `ProvaDeVidaProvider` com `configurado`, um Mock
   (cenário por variável) e um NaoConfigurada, no padrão de `shared/credito` e `shared/push`. O adaptador real é o
   `DiditProvaDeVidaProvider`, com as APIs avulsas chamadas pelo nosso servidor: prova de vida passiva e
   comparação 1:1 do rosto. As telas são nossas (04B–04F). Sem `DIDIT_API_KEY`, produção fica como hoje: explorar
   com a faixa "Em breve".
2. **A 29 fecha com esta frente.**
3. **A pré-aprovação sai da revisão da primeira leva no Hub.** Com todos os documentos aprovados, vira `APROVADA`.
   Com algum devolvido, vira `PENDENTE`, e o cliente reenvia pelo app. `RECUSADA` é ação explícita do corretor ou
   do Gerente.
4. **Cliente não aprovado não negocia.** Ele vê os imóveis e registra interesse, mas a negociação não começa. Vale
   para o cliente do app (`cliente.origem = 'APP'`) com a jornada antes de `APROVADA`, `CONTA_LIBERADA` ou
   `CONTA_CRIADA`. Amplia `negociacao/objects/exigirCreditoLiberado.ts`, que hoje só barra `BLOQUEADO_CORRETOR`. O
   cliente cadastrado pelo Hub segue como hoje. O interesse nunca é barrado.
5. **Primeira leva completa no app:**
   - o documento de identidade da 04B, como `RG_CPF`;
   - os contracheques (2, para formal e para as duas rendas);
   - o comprovante de residência.
6. **Conta sem senha.** A 05K confirma nome e WhatsApp e chama `contaCriada()`. Saem senha, Login e Recuperar senha.
7. **Desenho primeiro.** As telas que mudam entram no pen com o ok do Gabriel antes do código delas (como a PR B da
   frente 3).
8. **Termos novos.** Biometria é dado sensível (LGPD, art. 11), e a versão `2026-10` não fala de rosto. Entra uma
   versão nova de `TERMOS_VIGENTES` com o texto da biometria. A DW aprova o texto antes de ligar em produção.

## Decidido nesta spec

Pontos que as decisões acima não fecham. Cada um tem o motivo e o custo, se estiver errado.

- **R1. Quem revisa a pré-aprovação é o corretor da carteira.**
  - Por quê: o documento do onboarding, sem negociação, só alcança o correspondente pela negociação ativa
    (`AcessoAoDocumento.ts`, `doCorrespondente`). A decisão 4 impede a negociação antes da aprovação, então o
    correspondente nunca chegaria aos documentos. O Gerente só lê documento (decisão 11 do Hub). Sobra o corretor,
    que é quem fala com o cliente.
  - Custo: `APROVADO` é estado final do `Documento`, então o correspondente recebe a primeira leva já aprovada pelo
    corretor. Se discordar, pede outro arquivo (documento personalizado), como já pode.
- **R2. A trava da decisão 4 só vale com a prova de vida configurada.**
  - Por quê: sem a Didit, nenhum cliente do app passa da 04A. A trava prenderia todo cliente do app sem saída, o que a
    task 85 proíbe.
  - Custo: entre ligar o app e pôr a chave da Didit, o cliente do app negocia como hoje.
- **R3. O cliente recusado tem saída.** O Gerente libera depois da conversa (`RECUSADA → CONTA_LIBERADA`), como a 05J
  promete ("a conta fica disponível depois dessa conversa").
  - Custo: uma transição a mais, que só o Gerente alcança.
- **R4. O documento de identidade devolvido refaz a identidade.**
  - Por quê: o rosto foi comparado com o documento antigo. Aceitar outro documento sem nova comparação abriria a
    troca de documento depois do rosto.
  - Como fica: a jornada volta a `PODE_CONTINUAR`. A renda e os outros documentos ficam valendo.
  - Custo: o cliente refaz a 04B e o rosto.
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

## A prova de vida (Didit)

Conferido em 19/10 na documentação oficial (docs.didit.me).

**APIs avulsas, pelo nosso servidor**, autenticadas pelo cabeçalho `x-api-key`. Todas usam `multipart/form-data`.

1. **`POST https://verification.didit.me/v3/passive-liveness/`**
   - Campo `user_image`: a selfie.
   - Campo `face_liveness_score_decline_threshold`.
   - Resposta: `liveness.status` (`Approved` ou `Declined`), `liveness.score` (0–100) e `liveness.warnings[]`.
2. **`POST https://verification.didit.me/v3/face-match/`**, só se a prova de vida aprovar.
   - Campo `user_image`: a selfie.
   - Campo `ref_image`: o arquivo `RG_CPF` da 04B, lido do Storage.
   - Campo `face_match_score_decline_threshold`.
   - Resposta: `face_match.status`, `face_match.score` e `face_match.warnings[]`.

**Nas duas chamadas:**
- `save_api_request=false`, para a Didit não guardar a sessão nem as imagens e não cadastrar o rosto na busca dela.
  A checagem de lista de bloqueio roda assim mesmo.
- Sem `vendor_data`: o CPF e o id do cliente não vão para a Didit.

**Imagens:**
- Formatos: jpg, jpeg, png, webp ou tiff.
- No máximo 5 MB por imagem; acima disso a Didit devolve 400.
- Um rosto de frente. A Didit comprime para cerca de 0,5 MB, então resolução alta não ajuda.
- Por isso o `RG_CPF` do app é **só imagem** (jpg, png ou webp, até 5 MB, sem PDF), e o app reduz a foto antes de
  enviar.

**Limiares** (constantes com nome em `shared/provaDeVida/`):

| Constante | Valor | Por quê |
|---|---|---|
| `LIMIAR_DE_VIDA` | 30 | É o padrão da Didit. A documentação manda subir para ser mais estrito, mas não indica outro número. |
| `LIMIAR_DO_ROSTO` | 60 | É o alto da faixa 50–60 que a Didit indica para verificação mais estrita. Aceitar o rosto errado é fraude. Recusar tem saída: nova tentativa, outro documento ou a corretora. A auditoria grava os dois scores; se o documento antigo recusar demais, baixa para 50. |

A Didit aprova só acima do limiar. Nós aceitamos só `status = Approved` nas duas.

**O resultado, como a API traduz:**

| Didit | `resultado` | App |
|---|---|---|
| as duas `Approved` | `CONFIRMADO` → `faceConfirmada()` | 04F, depois 04G (reação local) |
| `NO_FACE_DETECTED` | `SEM_ROSTO` → `faceFalhou()` | 04H, "não vimos seu rosto" |
| outro `Declined` na prova de vida, ou `LOW_FACE_MATCH_SIMILARITY` | `NAO_CONFIRMADO` → `faceFalhou()` | 04H, texto genérico (não conta que viu ataque) |
| `NO_REFERENCE_IMAGE` (sem rosto no documento) | `DOCUMENTO_SEM_ROSTO` → `faceFalhou()` | volta à 04B: "não achamos o rosto no documento" |
| 400 | `IMAGEM_INVALIDA`, sem transição | pede outra foto |
| 403, 429, 5xx ou mais de 15 s (`comLimite`) | 503 `PROVA_DE_VIDA_INDISPONIVEL`, sem transição | "não foi possível agora" |

O 403 também é "sem crédito". Só a resposta 200 é cobrada.

**Preço e limites:**
- **Preço:** só a resposta 200 é cobrada. A página de preços da documentação diz US$ 0,05 por chamada de cada API. A
  página pública diz US$ 0,10 a prova de vida e US$ 0,05 a comparação. Uma tentativa completa sai entre US$ 0,10 e
  0,15.
- **Sem cota grátis:** as 500 verificações grátis por mês são só do fluxo hospedado ("Standalone APIs … do not include
  the free workflow tier"). Os créditos são pré-pagos, o que já é um teto natural.
- **Limite da Didit:** 300 escritas por minuto por chave.
- **Onde a Didit processa:** "By default, all data is processed and stored in the EU on AWS infrastructure". A Didit
  é da Espanha e diz cumprir a GDPR, como operadora. Os termos dizem isso (decisão 8).
- **Certificação:** a prova de vida da Didit tem iBeta nível 1 (ISO 30107-3). A documentação não diz se cobre a
  passiva; conferir com eles.

**Antes de chamar a Didit**, para proteger os créditos:
- `TENTATIVAS_DE_ROSTO_POR_DIA = 5` por cliente, nas últimas 24 horas. A tabela `prova_de_vida` guarda toda tentativa
  que chegou à Didit, mas o limite conta só as que tiveram resultado: `CONFIRMADO`, `NAO_CONFIRMADO`, `SEM_ROSTO` e
  `DOCUMENTO_SEM_ROSTO`.
- Limite por IP: `criarRateLimit({ limite: 20 })` na rota, com a janela padrão.
- Passou de qualquer um dos dois: **429 `PROVA_DE_VIDA_EM_EXCESSO`**, sem chamar a Didit. A 04H mostra só "Falar com
  minha corretora".

**A selfie nunca é guardada.** Ela chega à API no corpo do pedido, vai à Didit e é descartada. Não passa pelo Storage,
não vai para o log e não entra na auditoria. A auditoria grava o `resultado` e os dois scores. O `RG_CPF` é documento e
fica guardado, como a spec de arquitetura manda ("Retenção").

**Alternativa registrada, sem fazer agora: o fluxo hospedado da Didit** (link ou SDK web, com webhook). Ele tem três
vantagens:
- protege melhor contra foto pronta injetada, porque a captura fica com eles;
- tem as 500 verificações grátis por mês;
- traz a leitura do documento.

O custo é que as telas 04B–04F passam a ser as deles, fora do nosso desenho. Começamos pelas APIs avulsas. Se aparecer
fraude, ou se o custo pesar, o fluxo hospedado vira o caminho: a troca fica dentro do adaptador e das 04B–04F.

## API

**Porta (`shared/provaDeVida/`)**
- `ProvaDeVidaProvider` com:
  - `configurado: boolean`;
  - `confirmar({ selfie, documento }): Promise<ResultadoDaProvaDeVida>`, com o `resultado` e os scores.
- `ProvaDeVidaNaoConfigurada`, quando `configurado` é falso.
- `MockProvaDeVidaProvider`, com o cenário em `PROVA_DE_VIDA_CENARIO`: `CONFIRMADO` (padrão), `NAO_CONFIRMADO`,
  `SEM_ROSTO`, `DOCUMENTO_SEM_ROSTO` ou `INDISPONIVEL`.
- `DiditProvaDeVidaProvider`, configurado quando há `DIDIT_API_KEY`.
- No registry: o real usa a Didit se houver a chave e o NaoConfigurada se não houver; o mock e o de integração usam o
  Mock.

**Rotas do app**, todas atrás do `portaDoApp`:

| Rota | O que faz |
|---|---|
| `POST /documentos/onboarding` | Ganha `tipo`: `RG_CPF`, `CONTRACHEQUE` (o padrão, como hoje) ou `COMPROVANTE_RESIDENCIA`. Detalhes abaixo. |
| `POST /documentos/onboarding/:id/confirmar` | `RG_CPF` chama `documentoEnviado()`. `CONTRACHEQUE` segue em `registrarDocumentoDeRenda()`. `COMPROVANTE_RESIDENCIA` só registra. |
| `POST /identidade/rosto` | `{ selfie: base64, consentimento: { versao } }`. Detalhes abaixo. |
| `POST /jornada/renda` | `{ tipo, valorMensalCentavos? }`. O cliente declara a renda. Detalhes abaixo. |
| `POST /jornada/analise` | `enviarParaAnalise()`. Sem a lista completa dá 409 `DOCUMENTOS_INCOMPLETOS`. |
| `POST /jornada/conta` | `{ nome, whatsapp }`. Grava no cliente e chama `contaCriada()`. |

Detalhes de `POST /documentos/onboarding`, por tipo:
- **`RG_CPF`:**
  - só imagem, até 5 MB;
  - só em `PODE_CONTINUAR`, `DOCUMENTO_ENVIADO` ou `FACE_FALHOU`;
  - só com a prova de vida configurada; sem ela, 404.
- **`COMPROVANTE_RESIDENCIA`:** só em `TIPO_RENDA_ESCOLHIDO` ou `DOCUMENTOS_PENDENTES`.

Detalhes de `POST /identidade/rosto`:
- A versão do consentimento tem de ser a vigente; senão, 422 `TERMOS_DESATUALIZADOS`.
- Corpo de até 7 MB só nesta rota (a selfie de 5 MB em base64).
- Sem prova de vida configurada, 404.
- Erros: 429 `PROVA_DE_VIDA_EM_EXCESSO`, 503 `PROVA_DE_VIDA_INDISPONIVEL` e 422 `IMAGEM_INVALIDA`.

Detalhes de `POST /jornada/renda`:
- Grava a renda com `Cliente.declararRenda` e chama `rendaInformada()` na mesma transação.
- Antes da análise, aceita trocar a renda; a jornada só muda de estado saindo de `IDENTIDADE_CONFIRMADA`.

**Jornada**
- **Transições novas:**
  - `DOCUMENTO_ENVIADO → DOCUMENTO_ENVIADO`: outro documento antes do rosto;
  - `FACE_FALHOU → FACE_FALHOU`: nova tentativa que falha;
  - `FACE_FALHOU → DOCUMENTO_ENVIADO`: outro documento;
  - `EM_ANALISE → PODE_CONTINUAR`: R4;
  - `RECUSADA → APROVADA`: R3.
- **`rendaInformada(renda)`:** passa direto a `DOCUMENTOS_PENDENTES` quando os contracheques já estão contados. Isso
  vale para o informal (0, como hoje) e para quem volta pela R4.
- **`enviarParaAnalise(renda, { comprovante })`:** exige os contracheques da renda e o comprovante.
- **`preAprovacaoPendente(contrachequesDevolvidos)`:** desconta da contagem só os contracheques devolvidos. O
  comprovante devolvido não desconta nada.
- **Métodos novos:**
  - `identidadeDevolvida(contrachequesDevolvidos)`: R4, com o mesmo desconto;
  - `liberadaDepoisDaRecusa()`: R3, transição dupla até `CONTA_LIBERADA`, salva uma vez. O "Estados de passagem" do
    `CLAUDE.md` passa a citá-lo.
- **`telaAtual()`:**
  - `TIPO_RENDA_ESCOLHIDO` e `DOCUMENTOS_PENDENTES` mostram a 05C. Os sub-passos 05C → 05E → 05F são do app, pelos
    campos do `GET /jornada`.
  - Sai a regra "lista completa → explorar" da frente 2: agora o cliente ainda tem o comprovante e o envio para fazer.
  - `RECUSADA` vai ao explorar (task 85: nunca uma tela de espera).

**`GET /jornada`**
- **Campos novos:**
  - `comprovanteEnviado: boolean`: há comprovante confirmado que não foi devolvido;
  - `devolvidos: { tipo, motivo }[]`: os documentos devolvidos na pré-aprovação que ainda não foram reenviados.
- **Sem a prova de vida configurada:** `PODE_CONTINUAR`, `DOCUMENTO_ENVIADO` e `FACE_FALHOU` têm `telaAtual =
  EXPLORAR`. O `estado` diz ao app qual faixa mostrar, como a task 85 já faz.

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
  prova de vida configurada.
- **Com qual erro:** o mesmo `CREDITO_NAO_LIBERADO` de hoje.
- **O que mais mudam:**
  - as leituras do Hub que desligam "Iniciar negociação" (`DrizzleLeiturasDoCorretor`, `DrizzleLeiturasDoHub`)
    seguem a mesma regra;
  - o `RegistrarInteresse` não muda.

**Migration (aditiva):** tabela `prova_de_vida`, uma linha por tentativa e sem imagem nenhuma. Colunas:
`id`, `cliente_id`, `criada_em`, `resultado`, `score_vida`, `score_rosto` e `consentimento_versao`. Serve à conta das
tentativas e guarda a prova do consentimento. A PR dela só mescla depois da migration em produção
(`scripts/release/manual.ts`); se o verificador segurar, espera o Gabriel.

## Site

Os termos ganham a seção do rosto:
- **o que:** uma foto do rosto, só para comparar com o documento;
- **quem processa:** a Didit, empresa da Espanha, na União Europeia;
- **o que fica guardado:** nem nós nem a Didit guardamos a foto;
- **o consentimento:** é pedido à parte, na 04A.

A versão muda para `2026-11` (`TERMOS_VIGENTES`). A PR só mescla com o texto aprovado pela DW.

## Pen (`design/dw-aprova-e-hub.pen`)

Com o ok do Gabriel, antes das PRs de tela. As telas que já existem e não estão listadas ficam como estão.

- **04A:** a linha de aceite do rosto (R6) e o botão só ativo com o aceite.
- **04B, 04C:** "foto da frente do documento, onde aparece o seu rosto".
- **04H:** as três variantes: sem rosto, não confirmado e documento sem rosto.
- **05C:** "Seus dois últimos contracheques".
- **05D:** sai do fluxo (o informal não manda nada na entrada) e vai para a área de fora de uso, com as 08–12.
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

**Envio de arquivo (nasce aqui, a task 31 reaproveita):**
- `src/lib/envio.ts`: iniciar, enviar à URL assinada e confirmar. Reduz a imagem a 1600 px em JPEG antes de enviar, e
  aceita PDF só onde o tipo deixa.
- `src/ui/EnvioDeArquivo.tsx`: câmera ou galeria, progresso e erro.
- Recebe as funções de iniciar e confirmar. Assim a segunda leva da 31 usa o mesmo componente com as rotas dela.

**Câmera do rosto.** `getUserMedia` com a câmera da frente, no círculo do componente C2 · Câmera facial. Na 04E, um
quadro é capturado depois de 3 s e vai como JPEG. No Android, o `AndroidManifest.xml` ganha a permissão `CAMERA`; o
WebView do Capacitor pede a permissão em tempo de execução. Conferir no APK.

**Fluxo:**
1. 04A (aceite) → 04B → 04C → 04D → 04E.
2. O resultado:
   - `CONFIRMADO`: 04F, depois 04G (reação local) → 05A;
   - outros: 04H;
   - `DOCUMENTO_SEM_ROSTO`: volta à 04B.
3. 05A → 05B (`POST /jornada/renda`) → 05C (contracheques, menos para o informal) → 05E → 05F (`POST
   /jornada/analise`) → 05G (reação local) → explorar com a faixa.
4. Na volta:
   - `devolvidos` com algum item: a 05I primeiro;
   - `CONTA_LIBERADA`: 05H → 05K (`POST /jornada/conta`) → explorar.

**Mapa de telas.** O `FORA_DO_APP_POR_ENQUANTO` de `src/lib/telas.ts` sai. A faixa passa a vir do `estado`:
`PODE_CONTINUAR`, `DOCUMENTO_ENVIADO` e `FACE_FALHOU` com `telaAtual = EXPLORAR` mostram "Em breve"; `EM_ANALISE` e
`RECUSADA` mostram as faixas novas.

**Erros novos no mapa (`src/api/erros.ts`):**
- `PROVA_DE_VIDA_EM_EXCESSO`
- `PROVA_DE_VIDA_INDISPONIVEL`
- `IMAGEM_INVALIDA`
- `DOCUMENTOS_INCOMPLETOS`
- `TIPO_NAO_EXIGIDO`

**Régua.** Dois grupos novos:
- `app-identidade`: 04A–04H;
- `app-preaprovacao`: 05A–05K, as faixas novas e a 05I.

## Entrega

| PR | O que entra | Depende de |
|---|---|---|
| A | Pen: as telas acima e o bloco do Hub. Só mescla com o ok do Gabriel | — |
| B | API identidade: porta, Mock e NaoConfigurada, `RG_CPF` pelo app, `POST /identidade/rosto`, limites, migration `prova_de_vida`, transições do rosto, `GET /jornada` sem prova de vida | — |
| C | API pré-aprovação: renda, comprovante, análise, rotas do Hub, R3, R4, e-mail, trava da negociação, `telaAtual` nova | B |
| D | `DiditProvaDeVidaProvider`, com teste de integração contra a chave de teste da Didit (pulado sem a chave) | B |
| E | App identidade: envio de arquivo, câmera, 04A–04H, `app-identidade`, e2e contra o Mock | A, B |
| F | App pré-aprovação e conta: 05A–05K, faixas, `app-preaprovacao`, e2e até `CONTA_CRIADA` | A, C, E |
| G | Hub: bloco "Pré-aprovação do app", fila do corretor e do Gerente, "Iniciar negociação" desligado pela trava | A, C |
| H | Termos `2026-11` no site e na API (só com o texto aprovado pela DW), README, `BACKLOG.md`, `estado-do-projeto.md` e o passo a passo de ligar | todas |

B e A andam em paralelo. Depois de B, C, D e E andam em paralelo.

## O que toca a task 31

- **O mesmo `.pen`:** o desenho da 31 só começa depois do ok na PR A.
- **O envio de arquivo nasce na PR E.** A segunda leva da 31 usa o mesmo componente; a 31 não cria outro.
- **A barra de baixo (Minha compra, Notificações, Perfil) é da 31.** Esta frente não mexe nela.
- **O cliente com conta criada cai no explorar.** O que ele vê depois disso é da 31.

## Testes

- **API** (`bun test` de dentro de `packages/api`, Postgres na 5437):
  - cada transição nova da `Jornada`, e as que continuam proibidas;
  - `enviarParaAnalise` sem comprovante dá `DOCUMENTOS_INCOMPLETOS`;
  - a jornada não muda enquanto algum documento do conjunto aguarda revisão;
  - devolver o contracheque desconta um, e devolver o comprovante não desconta;
  - o contracheque reenviado entra no conjunto no lugar do devolvido, e o aprovado continua contando;
  - devolver o `RG_CPF` volta a `PODE_CONTINUAR` com a renda e os contracheques mantidos;
  - todos aprovados: `CONTA_LIBERADA`, e o e-mail sai;
  - a trava: o cliente do app não aprovado não negocia, o do Hub negocia, e sem prova de vida configurada ninguém
    muda (R2). Contra o Postgres;
  - o limite de tentativas não chama o provider na sexta;
  - a selfie não aparece na auditoria nem no log;
  - o `GET /jornada` sem prova de vida mostra o explorar.
- **Adaptador:** a tradução de cada resposta da Didit (as duas `Approved`, cada warning, 400, 403, 429 e tempo
  esgotado), com o `fetch` falso. Contra a Didit de verdade, só com a chave de teste.
- **App** (funções puras): o mapa de faixas por `estado`, a redução da imagem e o mapa de erros.
- **Telas:** `bun fidelity --group app-identidade` e `--group app-preaprovacao` saindo com código 0.
- **e2e (Playwright), contra a API local com o Mock:**
  - do CPF à conta criada, com a aprovação feita pelas rotas do Hub;
  - o rosto não confirmado e a nova tentativa;
  - um documento devolvido e reenviado.
- **Prova do vermelho:** sem a trava nova, o teste do cliente não aprovado abre negociação.

## O que o Gabriel faz fora do código

Na ordem:
1. Aprovar o desenho da PR A.
2. Levar o texto dos termos `2026-11` à DW.
3. Criar a conta na Didit (business.didit.me) e comprar créditos. As APIs avulsas não têm cota grátis.
4. Gerar a chave da API.
5. Quando a PR H estiver na `main` com o texto aprovado: pôr `DIDIT_API_KEY` no Render. É a única variável nova. O
   `PROVA_DE_VIDA_CENARIO` só existe em dev e no e2e.
6. Testar de ponta a ponta em produção com um CPF de teste.
7. Mudar a ClickUp da 29.

## Fora desta frente

- A segunda leva, Minha compra, Notificações, push e Perfil (task 31).
- A data de emissão do comprovante e a conferência dela pela API (R5).
- O fluxo hospedado da Didit (registrado como alternativa).
- Publicação nas lojas.

## Riscos

- **Foto pronta injetada.** Sem a captura deles, quem mexe no app pode mandar uma foto que não veio da câmera. A prova
  de vida passiva pega parte disso (tela, papel e máscara, pela certificação), mas não tudo. Saída: o fluxo hospedado.
- **Documento antigo.** A foto velha do RG pode ficar abaixo de 60. Saída: o ajuste do limiar pela auditoria.
- **Crédito acabou.** A Didit responde 403, e o app mostra "não foi possível agora". Sem alerta automático nesta
  frente: o Gabriel acompanha o saldo no painel da Didit.

## Pronto quando

- As oito PRs estão na `main`, com os testes acima passando e o vermelho provado.
- O e2e vai do CPF à conta criada contra o Mock.
- O `DiditProvaDeVidaProvider` passou contra a chave de teste da Didit.
- Sem `DIDIT_API_KEY`, produção mostra o explorar com a faixa, como hoje.
- O `BACKLOG.md` e o `docs/estado-do-projeto.md` registram a 29 como entregue.
