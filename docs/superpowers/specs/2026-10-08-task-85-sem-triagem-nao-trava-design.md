# Task 85 · O cliente sem triagem não trava

Reunião de 08/10/2026, ClickUp `86e3n5z8a`.

## A decisão

O cliente que ainda não foi triado, ou cuja pré-aprovação ainda está em análise, **não fica preso numa
tela de "em análise"**. Ele vê os imóveis e registra interesse. **Abrir negociação continua com as travas de
antes**: a jornada `BLOQUEADO_CORRETOR` não abre (`exigirCreditoLiberado`), e a análise de crédito é
etapa do processo desde a task 65 (a `EM_ANALISE` da jornada nunca travou a negociação). A conta
continua vindo depois da pré-aprovação.

## Onde travava

| Ponto | Antes | Agora |
|---|---|---|
| `Jornada.telaAtual()` em `EM_ANALISE` | `05G-preaprovacao-em-analise`, sem saída: nenhum usecase chama `preAprovacaoAprovada/Pendente/Recusada` desde que a análise virou etapa do processo (task 65) | `13-explorar`. O `estado` (`EM_ANALISE`) diz ao app o aviso a mostrar |
| `Jornada.telaAtual()` em `BLOQUEADO_CORRETOR` (bureau, antes da task 58) | `07-resultado-precisa-avaliar`, esperando o corretor liberar | `13-explorar`. A negociação segue travada até o "Liberar" da B02 |
| `DOCUMENTOS_PENDENTES` com os 4 documentos enviados (review da #217) | A lista de documentos, sem nada para fazer: é onde o cliente para de verdade, porque nenhum usecase chama `enviarParaAnalise()` (o `ConfirmarDocumentoDoOnboarding` só registra o documento), então a `EM_ANALISE` não se alcança em produção | `13-explorar`. O `documentosEnviados` (4 de 4) diz ao app que a lista está completa |
| Explorar | Só em `CONTA_CRIADA`, depois de identidade, face, documentos e aprovação | Também em todo estado que espera outra pessoa |
| `POST /interesses` (app) | Já não olhava a jornada, só o token | Igual, agora com teste que prova (`RegistrarInteresse.integracao.test.ts`) |
| `GET /empreendimentos` | Já era público | Igual |
| Spec de arquitetura | "a conta só é liberada depois de… pré-aprovação" lido como trava de tudo | Nota da task 85 no topo |

O que **não** muda:

- `exigirCreditoLiberado`: só a jornada `BLOQUEADO_CORRETOR` trava a negociação, como desde a task 60.
- A triagem do lead (task 62) nunca travou nada no Hub ("Sem trava por triagem", spec da 62). O "Enviar ao
  corretor" da A02 não depende dela.
- Os estados em que o cliente tem o que fazer (identidade, face, renda, documentos, criar a conta) seguem
  mandando para a tela do passo. O catálogo é público e o interesse só pede o token, então o app pode
  oferecer "Ver imóveis" de qualquer tela do onboarding.
- As telas 05G e 07 continuam no `TelaId`: viram reação local do app, como a 04G, a 05H e a 05I (CLAUDE.md,
  "Estados de passagem e telas do app"). A 05G aparece quando o próprio cliente envia os documentos.

## Fora do escopo

- `RECUSADA` continua na `05J`. Hoje ninguém chega lá (sem chamador), e se o cliente recusado também
  explora é decisão que a reunião não tomou.
- O app do cliente não existe neste repo: o contrato do `GET /jornada` é o que ele vai seguir.
- Sem migration.
