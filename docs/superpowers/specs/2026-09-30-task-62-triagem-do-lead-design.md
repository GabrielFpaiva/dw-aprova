# Task 62 · Hub · Triagem do lead e delegação ao correspondente

Da supertask da reunião de 29/09 (noite), frente D, decisão 5
(`2026-09-29-supertask-reuniao-gerente-design.md`): o lead ganha a **triagem** — o que o Gerente
apurou do nome da pessoa, antes de mandá-la a um corretor —, e o Gerente pode **delegar** a triagem de
um lead a um correspondente. Não é análise de crédito (essa é a 65). Migration
`0054_triagem_do_lead`. Depende da 60 (lead para todo cliente, a fila do Gerente com o lead da captura).

## O que muda

### Modelo (migration 0054)

`lead` ganha, todas anuláveis:

| Coluna | O quê |
|---|---|
| `triagem varchar(32)` | `TriagemDoLead`: `NOME_LIMPO`, `NOME_SUJO`, `NOME_LIMPAVEL`, `CARTA_COM_OUTRO_CORRESPONDENTE`, `OUTRO` (`CHECK lead_triagem_valida`) |
| `triagem_descricao varchar(500)` | obrigatória no `OUTRO` (`CHECK lead_triagem_outro_exige_descricao`); nota opcional nas outras |
| `triada_por uuid → usuario`, `triada_em` | quem triou e quando (`CHECK lead_triagem_tem_rastro`) |
| `triagem_delegada_a uuid → usuario`, `triagem_delegada_em` | a delegação **viva** a um correspondente; índice próprio (`CHECK lead_delegacao_tem_data`) |

- Triar de novo sobrescreve: a última triagem vale, e a trilha (`triar_lead`) guarda as anteriores.
- A delegação é viva enquanto `triagem_delegada_a` não é nula. Ela acaba quando alguém tria (o
  correspondente ou o próprio Gerente), quando o Gerente a retoma e quando o correspondente sai ou
  deixa de ser correspondente. Delegar de novo troca o correspondente. Um lead já triado pode ser
  delegado (uma segunda opinião): a C01 mostra "antes: Nome limpável".
- A delegação fica gravada no lead que sai da fila do Gerente (negociação viva, encerrado): some da
  C01 e da A02, mas volta com o `delegadaEm` antigo se o lead voltar à fila, e conta nos
  `triagensDevolvidas` da saída do correspondente.
- **Triar e delegar não mexem no estado do lead nem no `updated_at`.** A espera da fila (A02, B02,
  fila do dia) é contada do `updated_at`, e triar não é contato: o repositório grava a triagem por
  `salvarTriagem`, que só escreve as seis colunas. Nenhuma fila muda de membro por causa da triagem.

### Entidade e usecases (`lead`)

- `Lead.triar({ triagem, descricao, usuarioId })` (`DESCRICAO_OBRIGATORIA` no `OUTRO` sem texto),
  `delegarTriagem(correspondenteId)`, `retomarTriagem()` (`TRIAGEM_NAO_DELEGADA` sem delegação viva).
- `PUT /leads/:id/triagem` — **`TriarLead`**, Gerente e correspondente. O Gerente tria qualquer lead; o
  correspondente, só o delegado a ele: os outros respondem 404 `LEAD_NAO_ENCONTRADO`, como a carteira
  alheia ao corretor. O lead é lido travado (`FOR UPDATE`), então um "Retomar" simultâneo se enfileira.
  O correspondente lê antes a própria linha com `FOR SHARE` (ativo e correspondente, senão 404), na
  ordem da `DelegarTriagem`: gravar `triada_por` toma `FOR KEY SHARE` nessa linha (é FK), e a saída
  dele trava o usuário antes de devolver as triagens — travar o lead primeiro dava deadlock (review da
  #187, `TriarLead.corrida.test.ts`).
  422 `DESCRICAO_OBRIGATORIA`. Evento `triar_lead` `{ triagem, delegada }` — **sem a descrição**, que é
  texto livre sobre a pessoa (como o texto da anotação da 67).
- `PUT /leads/:id/triagem/delegacao` — **`DelegarTriagem`**, só Gerente. Só correspondente **ativo**
  (indisponível serve, como na redistribuição): 422 `CORRESPONDENTE_INVALIDO`. A pessoa é lida com
  `FOR SHARE` (`findByIdCompartilhado`): a desativação dela espera, ou é esperada e a delegação vê o
  `ativo` falso. Evento `delegar_triagem` `{ correspondenteId, correspondenteNome }`. Só o lead que
  está na fila do Gerente (`exigirNaFilaDoGerente`: não encerrado, sem negociação viva, conferido com
  o lead travado): a A02 velha delegando o que saiu dela é 409 `LEAD_FORA_DA_FILA`, nada gravado —
  sem isso a delegação ficava onde nem a A02 nem a C01 a mostram. O mesmo 409 para o correspondente
  que tria pela C01 velha o lead que saiu da fila (o Gerente tria qualquer um). A negociação que
  começa ao mesmo tempo trava o cliente, não o lead, e não espera por esta conferência: termina no
  mesmo lugar que a negociação que começa logo depois da delegação (a delegação fica no lead fora da
  fila, abaixo). O site trata o 409 como linha velha: relê, fecha o diálogo e diz sobre a lista.
- `DELETE /leads/:id/triagem/delegacao` — **`RetomarTriagem`**, só Gerente. Sem delegação viva (a A02
  velha: o correspondente já triou, outra aba retomou) é 409 `TRIAGEM_NAO_DELEGADA` sem gravar nada; a
  A02 relê e diz o que houve. Evento `retomar_triagem` `{ correspondenteId }`. Retomar vale com o lead fora da fila:
  é como o Gerente limpa uma delegação que ficou.

### A saída do correspondente devolve a triagem (`equipe`)

`DesativarUsuario` (correspondente) e `EditarPermissoes` (de correspondente para outro papel) devolvem ao
Gerente, na mesma transação, as triagens delegadas à pessoa (porta `TriagensDelegadas`, Drizzle e Mock).
Sem destino a pedir: o Gerente delega de novo na A02. Os eventos `desativar_usuario` e
`editar_permissoes` ganham `triagensDevolvidas` (os ids) quando houve alguma. Sem isso o lead ficava
na lista de quem não entra mais nela.

### Leituras

- **A02 (`GET /hub/gerente/leads`)**: cada linha ganha `telefone` (o do cliente, ou o que a pessoa
  deixou na captura — a lacuna que a 60 deixou para cá), `triagem`, `triagemDescricao` e
  `triagemDelegadaA { id, nome }`; a leitura ganha `correspondentes` (os ativos, para o "Delegar"). A
  régua da fila não muda (extraída em `NA_FILA_DO_GERENTE`, que a lista do correspondente reusa).
- **C01 (`GET /hub/correspondente/triagens`, novo)**: `TriagensDoCorrespondente`, os leads delegados a
  ele, a delegação mais antiga primeiro, **na régua da A02** — o lead que saiu da fila do Gerente
  (negociação viva, encerrado) sai daqui também, e as duas listas nunca discordam. Traz nome, CPF
  inteiro (decisão abaixo), WhatsApp, origem, quando foi delegado e a triagem anterior.
  Cortada em 50 linhas, sem aviso, como as outras listas do Hub até a paginação (task 42): a
  delegação é feita à mão, lead a lead, e a mais antiga vem primeiro, então nenhuma fica para trás —
  a 51ª aparece quando uma das 50 é triada (aceito no review da #187).
- **Cópia do titular (LGPD)**: a seção "Acompanhamento comercial" leva a triagem (com o rótulo) e a
  descrição — "nome sujo" é dado pessoal.
- A B02 e a fila do dia do corretor **não** mudam: a triagem não troca estado nem membro de fila, e o
  corretor não a vê (ver "Fica de fora").

### Site

- **A02 do Gerente**: a coluna "MOTIVO DO BLOQUEIO" — sempre "—" desde a 58, sem fonte — vira
  **TRIAGEM**: o selo do resultado (a descrição no `title`), "Não triado", "com Rodrigo Caldas" quando
  delegada, e as ações "Triar" e "Delegar"/"Retomar". "Triar" abre o `DialogoDeTriagem` (resultado +
  descrição, "Salvar" só com a descrição no Outro); "Delegar" abre o `DialogoDeEscolha` com os
  correspondentes ativos (sem nenhum, a frase manda à Equipe e o botão fica desligado); "Retomar" é um
  clique (`useAcao`). O lead da captura mostra o WhatsApp junto do nome. O subtítulo da tela e o título
  ficam (A02 sem régua de fidelidade desde a 53).
- **C01 do correspondente**: o painel "Leads para triar", só quando há algum — sem delegação a C01 fica
  como no pen (P4p8F). Leitura à parte, viva (`LEITURAS_VIVAS`): a delegação do Gerente aparece sem F5.
  A falha dessa leitura vira a lista vazia (`vazioNaFalha` do `useLeitura`), e não erro: como erro, nem
  o SWR repetia nem a releitura viva relia (ela só relê com dado na tela), e o painel ficava sumido até
  o F5 mesmo depois de a API nova subir (review da #187).
- **Trilha (A12 e Histórico)**: títulos de `triar_lead` ("Lead triado · Nome sujo · pelo
  correspondente"), `delegar_triagem` ("para Rodrigo") e `retomar_triagem`; a saída do correspondente
  diz "2 triagens voltaram ao Gerente".
- `chamarApi` aceita `DELETE`.

### Deploy com site e API em momentos diferentes

- **Site novo, API velha**: a A02 sem `correspondentes` na resposta não oferece nenhuma ação na coluna
  (que a API velha responderia com 404); os campos novos são opcionais. A C01 com a leitura de triagens
  em 404 só não mostra o painel.
- **Site velho, API nova**: campos a mais na A02, ignorados.
- Um valor de triagem desconhecido do site sai legível ("nome em analise"), sem quebrar.

## Decisões por conta própria

- **CPF inteiro para o correspondente delegado.** É com ele que se olha o nome; o CPF mascarado não
  serve à tarefa. Só na lista dele, só dos leads delegados a ele, e só enquanto a delegação vive. O
  lead da captura não tem CPF: o correspondente pergunta pelo WhatsApp.
- **A coluna do motivo do bloqueio saiu da A02** para dar lugar à triagem (a API mantém
  `motivoDoBloqueio: null` na resposta, para o site velho).
- **Retomar sem delegação é 409, não 200.** O `Handler` exige evento em toda escrita; responder 200 sem
  mudar nada mentiria na trilha ou a encheria de eventos vazios. A A02 relê e explica.
- **Sem notificação ao correspondente** na delegação: a C01 relê sozinha. A central de notificações
  (task 23) pode avisar depois.
- **Sem trava por triagem** (ex.: `NOME_SUJO` não impede negociar). A 60 deixou a porta aberta "se o
  Gabriel quiser"; ninguém pediu.

## Vínculo lead ↔ cliente: fica para a 63

A lacuna da 60 (o lead da captura e o cliente que chega depois pelo CPF não se ligam; o lead da captura
fica fora dos fluxos do titular) **não é resolvida aqui**, de propósito:

- A triagem não precisa do CPF gravado: o Gerente ou o correspondente pergunta, olha o nome e grava o
  resultado. Gravar o CPF é criar (ou achar) o cliente — e aí entram a unicidade de `lead.cliente_id`
  (o CPF pode já ter cliente, com lead próprio: dois leads a fundir), o `cliente.corretor_id` e a
  origem — que são exatamente as perguntas da atribuição da 63 ("aceitar precisa gravar o
  responsável; para o da captura, o CPF ainda não existe").
- **Recomendação para a 63**: um "Vincular ao cliente" (CPF) no lead da captura, do Gerente na A02 ou
  do corretor depois do aceite, que cria o cliente (origem `HUB`) e grava `lead.cliente_id` na mesma
  transação; se o CPF já tem cliente **sem** lead, o lead da captura passa a ser o dele; se já tem
  cliente **com** lead, o da captura encerra apontando para o outro (a 63 decide o formato), e a
  triagem migra se o outro não tiver. O `nome`/`telefone` da captura ficam no lead (a origem é imutável).
- **LGPD**: continua o pré-requisito duro da 61 em produção. A 62 **acrescenta** dado pessoal ao lead
  da captura (a triagem e a descrição) e o leva à cópia do titular — mas só para o lead com cliente,
  porque a cópia lê o lead por `cliente_id`. O lead da captura só entra nos fluxos do titular com o
  vínculo da 63 (ou uma busca pelo telefone).

## Como as tasks seguintes estendem

- **63 (atribuição)**: o Gerente olha a triagem na A02 antes de mandar; a linha já tem o WhatsApp. A 63
  decide se o envio ao corretor encerra uma delegação viva (sugestão: não — são coisas independentes) e
  se a triagem aparece para o corretor que aceitou (B02/A04; hoje não aparece). O vínculo acima.
- **72 (filtros e etiquetas)**: filtrar a A02 por triagem (`triagem`, "não triado", "delegada") é um
  `where` sobre as colunas desta migration; a contagem por aba segue a regra da `contagem` da A02.

## Fica de fora

- O vínculo lead↔cliente e o alcance LGPD do lead da captura (acima, 63).
- Mostrar a triagem ao corretor (B02, A04) e no detalhe do cliente.
- Notificar o correspondente na delegação.
- Filtro por triagem na A02 (72).

## Migration

`0054_triagem_do_lead` (journal `when` 1790746700000): `ALTER` de `lead` com seis colunas anuláveis,
duas FKs para `usuario`, um índice e quatro `CHECK`s. Toda linha antiga cumpre (colunas nulas); sem dado
para converter. Idempotente (`IF NOT EXISTS` e constraints num `DO` que confere `pg_constraint`), como a
0050: **pode ir antes de a API do lote subir**, à mão pelo pooler com o ok do Gabriel, e o `migrate` do
fim do lote a roda de novo sem efeito. A API do lote lê e devolve as colunas em toda leitura e gravação
de lead pelo repositório (o `select`/`returning` do Drizzle as nomeia) e na A02: **sem a 0054, a A02, as
ações do lead na B02, os cadastros do Hub e a primeira tela do app (o `IdentificarCliente` grava o lead do
CPF novo) dão 500** — a ordem é a 0054 antes da API, nunca depois. Compatível com a API de antes (colunas que
ela não lê).

## Pronto quando

- Entidade: triar (OUTRO exige descrição, sobrescreve, encerra a delegação), delegar, retomar.
- Repositório: grava e relê; `salvarTriagem` sem `updated_at`; os `CHECK`s.
- `TriarLead`, `DelegarTriagem`, `RetomarTriagem` e as rotas (200/403/404/409/422);
  `TriagensDoCorrespondente`; `LeadsDoGerente` com a triagem, o WhatsApp e os correspondentes.
- A saída e a troca de papel do correspondente devolvem as triagens.
- Cópia do titular com a triagem.
- Site: coluna TRIAGEM da A02 com os três diálogos/ações, painel da C01, títulos da trilha; e2e
  `triagem-do-lead`.
