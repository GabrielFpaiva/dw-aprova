# Task 118 · O envio do lead a outra gerente

Pendência `118-envio-a-outra-gerente` (D-2 da #349): a gerente só enviava o lead a si mesma, porque a outra gerente não
tinha tela de aceite. Desde a #355 (27/10, `007ff6e8`) ela tem: no modo corretor, a B02 lista os envios para ela pelo id.
Pedido do Gabriel em 27/10: resolver a pendência. ClickUp da 118 (`86e3vgfjt`) já concluído; esta frente não mexe no quadro.

- **Papéis:** GERENTE (envia, na A02; recebe, e aceita na B02 do modo corretor); CORRETOR (nada muda).
- **Telas:** A02 (`/dwhub/leads` do Gerente, `LeadsConectada`, `DialogoDeEnvio`) e B02 (`/dwhub/leads` do corretor). Sem
  desenho novo no pen (o diálogo de envio e o aviso do topo não estão no pen).
- **Módulos:** `lead` (`EnviarLead`, `AceitarLead`), `hub` (`DrizzleLeiturasDoGerente`, `LeadsDoGerente`), a regra
  `leadEnviado` da notificação. Máquina do envio (`EnvioDoLead`) igual.
- **Fora do lugar óbvio:** a notificação `LEAD_ENVIADO` (sino e e-mail, `TIPOS_SO_NA_HORA`) e o link dela
  (`caminhoNoHub('lead', GERENTE)` = `/dwhub/leads`, a A02); auditoria igual (`enviar_lead`, `aceitar_lead`).
- **Repos e contratos:** um repo. Contrato API → site: `GET /hub/gerente/leads` ganha `enviosParaVoce` (opcional no
  site: ausente, sem aviso) e o `paraEnviar` passa a ter outras gerentes (o site já os mostra como opções). Sem
  migration: `envio_de_lead.corretor_id` não tem trigger de papel (0055), e o aceite grava `responsavel_id` e
  `corretor_id`, que a 0078 já aceita GERENTE.

## Decisões

- **D-1 · A gerente envia a outra gerente ativa, com o mesmo aceite em 5 minutos.** `EnviarLead` aceita destino GERENTE
  ativo; o envio a si mesma continua nascendo aceito (D-2 da #349). `AceitarLead` aceita quem é CORRETOR **ou GERENTE**
  no banco: a rota é só de CORRETOR (`papeis`), então a gerente aceita pelo modo corretor. `RecusarLead` não confere o
  papel do banco (só o destino), e já serve. **CONTESTÁVEL PELO P.O.** Decidido por: orquestradora (a pendência dizia que
  só faltava a tela de aceite).
- **D-2 · A gerente que recebe um envio sabe onde aceitar.** O link do sino e do e-mail leva à A02 (modo gerente), que
  não aceita. A A02 mostra um aviso no topo enquanto houver envio aguardando para ela ("Um lead foi enviado a você.
  Aceite até 14:32 no modo corretor.") com o botão "Atender como corretor", que entra no modo e abre `/dwhub/leads` (a
  B02). A notificação para a gerente diz o mesmo ("… · aceite no modo corretor"). Decidido por: orquestradora.
- **D-3 · O diálogo não marca quem é gerente.** As outras gerentes entram no `paraEnviar` por nome e e-mail, como os
  corretores; quem recebe é que precisa saber do modo (D-2). A própria gerente segue fora do `paraEnviar` (é o `voce`).
  **CONTESTÁVEL PELO P.O.** Decidido por: orquestradora.

## Inventário

- `packages/api/src/lead/usecases/EnviarLead.ts:49-51,75-79` — a trava de destino e o comentário da D-2 antiga.
- `packages/api/src/lead/usecases/AceitarLead.ts:72` — `eu.papel !== Papel.CORRETOR`.
- `packages/api/src/lead/usecases/RecusarLead.ts:22` — só o destino; nada muda.
- `packages/api/src/hub/repositories/DrizzleLeiturasDoGerente.ts:271-276` — `paraEnviar` só com CORRETOR; o `voce`
  (`:260-269`); e a leitura nova `enviosParaVoce` (o `expira_em` de cada envio aguardando com `corretor_id` dela e o
  lead na fila, `envioAguardando` e `LEAD_NA_FILA_DO_GERENTE` de `envioDoLead.ts`, como a B02 em
  `DrizzleLeiturasDoCorretor.ts:514`).
- `packages/api/src/hub/repositories/LeiturasDoHub.ts:1523-1526` e `packages/api/src/hub/usecases/LeadsDoGerente.ts:104-106`
  — tipo e schema (`paraEnviar` "só com corretores" vira "corretores e as outras gerentes").
- `packages/api/src/shared/notificacao/regras.ts` (`leadEnviado`) — a descrição para a gerente.
- `packages/site/components/hub/gerente/conectadas/LeadsConectada.tsx` — o aviso do topo (`enviosParaVoce`, relógio
  `agoraPeloServidor`), o texto em `lib/hub/envioDoLead.ts`; o "Não há outro corretor ativo na equipe." (`:788`) e o doc
  de `corretoresDoEnvio`; `components/hub/gerente/DialogoDeEnvio.tsx:15,21` (docs "os corretores"); `Leads.stories.tsx:264`.
- Fora, porque: `TransferirCarteira` e a D-5 da #349 (o destino da carteira segue só corretor; não é envio de lead);
  `RecusarLead` (não confere papel); `assumirOLead` e `DrizzleCarteiraDoCorretor` (não filtram papel; o caso próprio já
  passa por eles com a gerente); nenhuma rotina avisa a expiração do envio (`src/rotina`, `regras.ts`).
- `packages/site/lib/hub/modo.ts` (`trocarDeModo`) — ganha o destino (hoje fixo em `/dwhub`).
- Os vizinhos conferidos: o aviso do topo da A02 segue o padrão de `Nota`/aviso que a própria tela já usa; o `trocarDeModo`
  é o da #355 (replace, D-7).

## Critérios

- **C-1** · `EnviarLead`: destino GERENTE ativo que não é quem envia gera envio `AGUARDANDO` com 5 minutos (não nasce
  aceito); inativo ou CORRESPONDENTE/FINANCEIRO segue `CORRETOR_INVALIDO`; para si mesma, igual à #349. Teste no
  `EnviarLead` (integração). `[lógica]` `EnviarLead.handle`.
- **C-2** · `AceitarLead`: o destino GERENTE ativo aceita (pelo contexto do modo: papel efetivo CORRETOR, mesmo id), e o
  lead passa a ser dela (`assumirOLead`: `responsavel_id`/`corretor_id`). Desativada, `ENVIO_NAO_ENCONTRADO`. Teste.
- **C-3** · `paraEnviar`: `u.ativo and u.id <> gerenteId and (u.papel = 'CORRETOR' or u.papel in GERENTE_NO_BANCO)` —
  as outras gerentes ativas (também a linha `DONO` de antes da 0048), sem a própria. Teste da leitura.
- **C-4** · `enviosParaVoce`: o `expira_em` de cada envio aguardando para ela com o lead na fila (lista, o que vence
  primeiro antes); vazia sem envio, com envio expirado, aceito ou recusado. Uma data só mentiria com dois envios (o
  maior prazo diria "até 14:35" com o primeiro morrendo às 14:32). Teste da leitura. `[lógica]`
  `DrizzleLeiturasDoGerente` (leads).
- **C-5** · `leadEnviado`: para destino gerente, a descrição termina em "· aceite no modo corretor"; para corretor, igual.
  Teste em `derivar.test.ts`.
- **C-6** · A02: com algum prazo de `enviosParaVoce` no futuro (relógio do servidor), o aviso "Um lead foi enviado a
  você. Aceite até HH:MM no modo corretor." (com dois ou mais: "N leads foram enviados a você. O primeiro vence às
  HH:MM; aceite no modo corretor.", pelo menor prazo vivo) e "Atender como corretor"; ausente, vazia ou toda vencida, sem
  aviso. `[lógica]` `avisoDosEnviosParaVoce` em `lib/hub/envioDoLead.ts`. O botão chama
  `trocarDeModo(true, …, '/dwhub/leads')` (sem chamada à API). Teste do componente ou do puro do texto. Sem
  armazenamento: recarrega no modo gerente e o aviso continua (C-8 da #355).
- **C-7** · e2e: a gerente B vê o aviso na A02, toca "Atender como corretor", chega à B02 com o envio e o aceita (API
  simulada, cabeçalho `X-Hub-Modo`).
- **C-8** · Texto: `EnviarLead.ts` (comentário da D-2 antiga), `LeadsDoGerente.ts:105`, `LeiturasDoHub.ts:1524-1525`, o
  comentário de `DrizzleLeiturasDoGerente.ts:271` ("só corretor ativo"), `DialogoDeEnvio.tsx:15,21`, o vazio do diálogo
  ("Não há outro corretor ativo na equipe." → "Ninguém mais na equipe pode receber o lead.", `LeadsConectada.tsx:788` e
  `Leads.stories.tsx:264`) e o `contexto.md` §3 dizem a regra nova.

### Matriz de estados

| Ação | Momento | Comportamento | C-n |
|---|---|---|---|
| Enviar a outra gerente (A02) | ao abrir | o diálogo lista as outras gerentes ativas junto com os corretores | C-3 |
| | sucesso | igual ao envio a corretor: a linha mostra "Aguardando Bia · até 14:32" | C-1 |
| | recusa | `CORRETOR_INVALIDO` se ela foi desativada no meio; o texto de hoje | C-1 |
| Aviso "Atender como corretor" (A02 dela) | ao abrir | só com envio aguardando para ela, pelo relógio do servidor | C-4, C-6 |
| | durante | sem API: grava a chave e recarrega em `/dwhub/leads`; o segundo toque recarrega de novo | C-6 |
| | sucesso | a B02 dela lista o envio com "Aceitar" e "Recusar" | C-2, C-7 |
| | o prazo passa com o aviso na tela | o envio vencido sai da conta no relógio da tela; sem nenhum vivo, o aviso some | C-6 |
| Aceitar (B02 no modo) | recusa | expirado: `ENVIO_EXPIRADO` de hoje; desativada: `ENVIO_NAO_ENCONTRADO` | C-2 |

## Entregas

Uma PR, sem migration nem flag. O site tolera a API de antes: sem `enviosParaVoce`, nenhum aviso.

## Pré-revisão

Feita pelo advisor, não pelo `ts-revisor` em modo plano (tarefa pequena, ~200 linhas), 27/10. Tratados: 1 → C-4 e C-6
(lista de prazos em vez de uma data); 2 → inventário (carteira e rotina conferidas, textos do site, linhas "fora,
porque"); 3 → C-3 com o predicado literal (`GERENTE_NO_BANCO`); 4 → os testes vermelhos de C-1 (o `corretor_id` do
cliente não muda), C-2 (com o contexto do modo, e sem ele 403) e C-5 (`papelVigente`); 5 → o e2e parte do payload de
`e2e/leads-do-gerente.spec.ts` e simula a B02; 6 → aceito: na A02 dela a linha diz "Aguardando <o nome dela>", e o aviso
do topo explica. A revisão da branch passa a lista inteira do `revisar-pr` (`PASSADA: completa`).
