# Ligar a identidade no celular (task 29, frente 4; spec de 17/11)

Passo a passo para o Gabriel. A identidade não usa mais empresa de fora: o app compara o rosto com a foto do documento
no próprio celular (biblioteca Human, modelos servidos pelo app em `/modelos/`), e a API só grava o resultado, as notas
e a foto do documento. É de graça e não tem conta, chave nem webhook. Sem a variável abaixo no Render, a API responde
`PROVA_DE_VIDA_NAO_CONFIGURADA`, o app fica no explorar com a faixa "Em breve você confirma sua identidade por aqui" e a
negociação do cliente do app não espera a pré-aprovação.

Spec: `superpowers/specs/2026-11-17-task-29-identidade-no-celular-design.md`. Risco aceito (D-2): a decisão é do
aparelho, e quem mexe no app consegue fingir o resultado. As notas de cada verificação ficam na auditoria
(`registrar_identidade`) para ajustar os limiares (0,5 nas três, `packages/app/src/identidade/conferencia.ts`).

## 1. Antes do merge

1. **A DW aprova os termos `2026-12`** (`/termos` do site, seção "Confirmação de identidade"): a comparação é feita no
   celular, a foto do rosto não sai dele, e a Didit sai do "Com quem compartilhamos". O app instalado com a `2026-10`
   ou a `2026-11` segue entrando; a 04A exige a `2026-12` e, no app antigo, pede para atualizar.

## 2. O Render

No serviço da API (Environment):

| Variável | Valor |
|---|---|
| `IDENTIDADE_NO_CELULAR` | `true` |
| `APP_DO_CLIENTE_ABERTO` | `true` (sem ele, todas as rotas do app respondem 404) |

E apagar `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID` e `DIDIT_WEBHOOK_SECRET`: a API não lê mais nenhuma delas. Na Didit, a
conta pode ser fechada.

`PROVA_DE_VIDA_MOCK` só existe no e2e: não vai para o Render.

## 3. O APK

Gerar um APK novo com a API de produção (`packages/app/README.md`, "APK de teste"): o antigo ainda abre a Didit. A
permissão `CAMERA` já está no manifesto.

## 4. Testar no celular

Com um CPF de teste, no APK e no navegador do celular (`https://dw-aprova-app.vercel.app`):

1. A 04A ("Autorizo a DW a usar a foto do meu documento e do meu rosto só para confirmar que sou eu.") e "Começar".
2. A frente do documento pela câmera (RG, CIN ou CNH de papel) e a 04C "Confira a foto"; o verso; a selfie, piscando
   uma vez. A primeira abertura baixa uns 10 MB de modelos.
3. Confirmado: a 04G na hora e, no Hub, o `RG_CPF` em PDF na ficha ("Rosto comparado no celular do cliente em …") e a
   linha "Identidade confirmada no celular" na trilha, com as notas.
4. A fraude que precisa falhar: a selfie de uma foto na tela de outro celular, e o documento de outra pessoa. Anotar as
   notas da auditoria das duas para ajustar os limiares.
5. Pouca luz pede para acender a luz; a câmera negada pede para liberar nas configurações.

A CNH digital em PDF não entra: o app aceita só foto. Quem só tem a digital tira um print dela.

## Desligar

Apagar `IDENTIDADE_NO_CELULAR` (ou pôr qualquer valor diferente de `true`). O app volta ao explorar com a faixa "Em
breve" e a trava da negociação desliga (R2).
