# Task 29, frente 4 · A identidade no celular, sem a Didit

Substitui "A identidade pela Didit" da spec `2026-10-19-task-29-frente-4-identidade-e-pre-aprovacao-design.md`. O resto
daquela spec (pré-aprovação, primeira leva, conta, trava da negociação) continua valendo.

## Por que

Desde 01/11/2026 o plano grátis da Didit é US$ 10 de crédito por mês, uns 33 clientes completos, e a verificação pausa
quando o crédito acaba. O Gabriel quer custo zero, inclusive de servidor (17/11).

## Decisões (Gabriel, 17/11)

- **D-1 · Código aberto, sem fornecedor.** Nada pago, nada hospedado fora do que a DW já tem (Render, Vercel, Supabase).
- **D-2 · A decisão é da máquina, no celular do cliente.** O app acha o rosto no documento, confere que a selfie é de
  gente viva e compara os dois rostos. O corretor não decide o rosto. **Risco aceito:** a decisão sai do aparelho do
  cliente; quem souber mexer na API manda "confirmado" com qualquer foto. A revisão da primeira leva no Hub continua
  conferindo o documento (decisão 3 da spec de 19/10), não o rosto.
- **D-3 · A biblioteca é a Human** (`@vladmandic/human`, MIT, uso comercial livre): detecção de rosto, malha (piscada),
  `antispoof` e `liveness` (contra foto de foto) e o vetor do rosto com `human.match.similarity`. Descartados: servidor
  (a API tem 512 MB no Render), MediaPipe + Human (duas bibliotecas para ganhar só na piscada), face-api.js (parado
  desde 2020), InsightFace (licença não comercial). Ponto fraco: a última versão da Human é de ago/2025.

## Objetivos, não objetivos, anti-objetivos

- **Objetivo:** o cliente do app confirma a identidade sem custo por verificação, e a jornada segue igual
  (`identidadeDecidida()`, 04G, 04H, `RG_CPF` da primeira leva).
- **Não objetivos:** conferir se o documento é autêntico; ler o CPF do documento (a Didit comparava com o
  `expected_details`); conferir de novo no servidor; limitar tentativas (a decisão é do aparelho, o limite não protege).
- **Anti-objetivos:** a selfie sair do celular (biometria é dado sensível, LGPD art. 11; não há por que guardá-la);
  o Hub dizer que o documento foi "conferido" por alguém quando só o rosto foi comparado, e pelo celular.

## Como funciona

**No app (`packages/app`), depois do aceite da 04A:**
1. Foto do documento, frente e verso, pela câmera de trás (`getUserMedia`; no APK a permissão `CAMERA` já está no
   manifesto). A Human precisa achar um rosto na frente; sem rosto, pede a foto de novo ali mesmo, sem gastar nada.
2. Selfie pela câmera da frente, com o pedido de piscar. Passa quando a malha vê a piscada e `antispoof` e `liveness`
   ficam acima do limiar.
3. Compara o vetor do rosto da selfie com o do documento. Acima do limiar, confirmado; abaixo, rosto não confirmado.
4. Manda à API o resultado, os scores e as fotos do documento. **A selfie não sai do aparelho.**

A Human e os modelos (uns 11 MB: `blazeface`, `facemesh`, `faceres`, `antispoof`, `liveness`) carregam só na rota da
identidade, servidos pelo próprio app (Vercel e o pacote do APK). Os limiares começam nos da Human (similaridade 0,5)
e se acertam no spike (Etapa 0).

**Na API:**
- Rota nova `POST /identidade` (cliente, `portaDoApp`): o resultado (`CONFIRMADO`, `ROSTO_NAO_CONFIRMADO`,
  `DOCUMENTO_NAO_CONFIRMADO`), os scores e as imagens da frente e do verso (JPEG, com teto de tamanho).
- O miolo do `AplicarDecisaoDaIdentidade` fica: as travas (cliente → jornada), o `identidadeDecidida()`, o PDF do
  documento (`montarPdfDoDocumento`) gravado como `RG_CPF` antes da transação e apagado se não entrou, a pré-análise que
  reabre (106.5, E-4) e a auditoria com os scores (nunca imagem). Sai tudo que é da sessão da Didit.
- A porta continua decidindo se a identidade existe: o `configurado` que o `telaNoApp`, o `exigirCreditoLiberado` e os
  usecases da jornada já leem passa a vir de uma variável, `IDENTIDADE_NO_CELULAR=true`. Sem ela, produção fica como
  hoje (explorar com a faixa "Em breve"). É a chave para ligar só depois que a DW aprovar os termos novos.

**Sai (a Didit inteira):** `DiditProvaDeVidaProvider`, `AbrirSessaoDeIdentidade`, `ConsultarSessaoDeIdentidade`,
`ReceberAvisoDaDidit`, `ConferirSessoesDeIdentidade` e o passo dela na `RodarRotinaDiaria`, `POST /webhooks/didit` e o
middleware `avisoDaDidit`, `apagarNaDidit`, as variáveis `DIDIT_*`, o SDK `@didit-protocol/sdk-web` no app, a tela de
espera 04E (a decisão agora é na hora) e `docs/identidade-didit.md`. A tabela `sessao_de_identidade` fica sem uso:
apagá-la é migration que o release segura, e vai numa limpeza à parte.

**Termos e textos:**
- Versão nova de `TERMOS_VIGENTES` (`2026-12`) sem a Didit, dizendo que o rosto é comparado no celular e não sai dele.
  A DW aprova o texto antes de ligar a variável.
- 04A: "Autorizo a DW a usar a foto do meu documento e do meu rosto só para confirmar que sou eu." e a explicação sem
  "abre numa tela da Didit".
- Hub (`preAprovacao.ts`, `leituraDaAuditoria.ts`): "Conferido pela Didit (documento e rosto)" vira algo como "Rosto
  comparado no celular do cliente em DD/MM", para o corretor saber que o documento segue com ele.

**Telas novas (desenho primeiro, decisão 7 de 19/10):** a captura do documento (frente e verso), a selfie com o pedido
de piscar, e o carregando dos modelos. Entram no `design/dw-aprova-e-hub.pen` (o do app) com o ok do Gabriel antes do
código, e seguem a régua de fidelidade do `packages/app`.

## Entregas

0. **Spike descartável:** a Human num celular Android barato e num iPhone, pelo navegador e pelo APK, com RG e CNH de
   verdade. Mede: acha o rosto no documento? similaridade da mesma pessoa e de outra? a piscada e o `antispoof`
   pegam foto na tela? quanto tempo os 11 MB levam no 4G? **Se a Human não acha o rosto no RG ou não separa as pessoas,
   para aqui e volta à conversa.**
1. Pen: as telas novas, com o ok do Gabriel.
2. Uma PR: API, app, termos, textos do Hub e a remoção da Didit. Sem migration.
3. Ligar: a DW aprova os termos; `IDENTIDADE_NO_CELULAR=true` no Render; tirar as `DIDIT_*` de lá; APK novo.

## Decisões minhas (o Gabriel confere)

- Frente e verso sempre, também na CNH: o corretor confere o documento inteiro, e uma regra só é mais simples.
- Sem limite de tentativas no aparelho (o limite seria contornável pela mesma porta que a D-2 aceita).
- Os modelos servidos pelo próprio app, não por CDN: o APK funciona igual e não depende de terceiro.
- A tabela `sessao_de_identidade` fica até uma limpeza à parte.
- A variável `IDENTIDADE_NO_CELULAR` liga a identidade, no lugar das `DIDIT_*`.

## O que fica para quem constrói

- O formato do envio das imagens (multipart ou upload assinado, como o `/documentos/onboarding`) e o teto de tamanho.
- O desenho da porta (`ProvaDeVidaProvider` encolhida ou trocada) e os nomes dos usecases.
- Os limiares finais, a partir do spike.

## Spike (17/11)

Página descartável com a Human 3.3.6, medida pelo Gabriel na webcam do Mac (Chrome), com o RG dele:

| Caso | Similaridade | Antispoof | Liveness |
|---|---|---|---|
| Mesma pessoa, pouca luz | 0,42 | 0,62 | 0,99 |
| Mesma pessoa, luz acesa | 0,59 | 0,80 | 1,00 |
| Mesma pessoa, luz acesa | 0,63 | 0,65 | 0,99 |
| Outra pessoa | 0,31 | 0,69 | 0,95 |

- A Human achou o rosto no RG e separou as duas pessoas; a luz pesa mais que tudo (0,42 → 0,6).
- A primeira contagem de piscadas estava errada (23 e 74): conta só quando os dois olhos fecham no mesmo quadro,
  depois de pelo menos 300 ms abertos.
- **Decisão do Gabriel (17/11): o spike para aqui**, e a calibração vem do uso real. Limiares de partida: **0,5** na
  similaridade, no antispoof e no liveness (o da Human para a similaridade; os reais medidos ficaram de 0,62 a 1,00).
  A selfie confere a claridade antes de medir e pede mais luz. As notas de cada verificação vão para a auditoria, e é
  por elas que os limiares se ajustam.
- **Sem medir:** foto na tela de outro celular (se o antispoof pega), a CNH (só o RG foi medido) e o celular. Saem no
  teste do Gabriel no fim (Task 6).
