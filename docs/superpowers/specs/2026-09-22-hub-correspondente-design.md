# Hub · Visão do correspondente — telas C01–C07

> Task: Hub · Visão do correspondente (7 telas). Desenho: `design/dw-hub.pen`, y=6600, C01–C07.
> Irmã de `2026-09-21-hub-admin-leitura-design.md`: mesmas decisões (uma leitura por tela, na
> API; o back devolve dado, o front devolve texto; sem Mock do repositório de leitura). Aqui só
> o que muda.

**Revisado em 2026-09-23**, depois da entrevista de fluxo
(`docs/fluxo-do-correspondente-2026-09-23.md`). A entrevista fechou as oito lacunas que esta
spec deixava em aberto e mexeu nas etapas que as telas pintam. As seções afetadas dizem, no
lugar, o que deixou de valer.

## O que a task pede, e onde diverge do pen

- **Só os processos atribuídos.** Toda leitura do correspondente é recortada por
  `negociacao.correspondente_id = ctx.usuario.id`. Processo de outro correspondente responde
  **404**, não 403: dizer "existe, mas não é seu" já vaza que o cliente existe.
- **Navbar reduzida a Visão geral, Clientes e Financiamentos.** O pen desligava Clientes nas
  sete telas; a task manda ligar. O pen foi corrigido primeiro (item `i5izwY` ligado nas sete
  navbars) para a régua continuar medindo contra ele.
- **Ele não fala com o cliente.** Nenhum telefone, e-mail ou WhatsApp do cliente sai numa
  leitura do correspondente. O cabeçalho da C02 diz, em texto fixo: "contato com o cliente é
  sempre por ela" (a corretora da carteira).

Este último ponto ganhou consequência na entrevista: o correspondente decide **se** o corretor
fica sabendo de uma inconformidade. Quando é coisa que ele mesmo resolve, resolve e registra a
conformidade sem abrir pendência. Ver a C02, `acoes`.

## Rotas do site

| Rota | ADMIN_GERAL | CORRESPONDENTE |
|---|---|---|
| `/dwhub` | A01 | **C01** |
| `/dwhub/clientes` | A03 | A03 recortada (sem link para a A04, que é do admin) |
| `/dwhub/financiamentos` | A07 | A07 recortada ("Ver todos os 23" da C01 cai aqui) |
| `/dwhub/financiamentos/:id` | A08 | **C02** |
| `/dwhub/financiamentos/:id/simulacao` | — | **C04** |
| `/dwhub/financiamentos/:id/retorno` | — | **C05** |
| `/dwhub/documentos/:id` | — | **C03**, e o diálogo **C07** por cima |
| `/dwhub/disponibilidade` | — | **C06** (entra pelo botão de perfil da navbar) |

## Leituras — `GET /hub/correspondente/...`, papel `CORRESPONDENTE`

### C01 · Visão geral — `/hub/correspondente/visao-geral`
Processos abertos atribuídos a ele. Cada linha traz a **situação** e a **ação**, decididas aqui:

| Etapa do processo | Situação | Ação |
|---|---|---|
| `DOCUMENTOS_RECEBIDOS` | `SIMULAR` | `CADASTRAR_SIMULACAO` |
| `SIMULACAO` | `SIMULAR` | `CADASTRAR_SIMULACAO` |
| `AGUARDANDO_ASSINATURA` | `AGUARDANDO_ASSINATURA` | `ABRIR`, e `REGISTRAR_ENVIO` depois que o assinado chega |
| `DOCUMENTACAO_ENVIADA`, `EM_ANALISE` | `EM_ANALISE` | `REGISTRAR_RETORNO` |
| `PENDENCIA` | `PENDENCIA` | `ABRIR` |

**Três linhas mudaram em 23/09.** `AGUARDANDO_ASSINATURA` entrou, e `APROVADO` e
`CONTRATO_EMITIDO` saíram: a entrevista mostrou que a Caixa devolve dois retornos, conformidade
e inconformidade, e que conformidade já é o fim do processo bancário. As duas etapas
descreviam paradas que ninguém opera separadamente.

A situação de `AGUARDANDO_ASSINATURA` repete o nome da etapa, como `EM_ANALISE` e `PENDENCIA`
já fazem — são as três esperas de terceiro, e para elas a situação não acrescenta nada à etapa.

**O `REGISTRAR_ENVIO` sai de `SIMULACAO` e passa para `AGUARDANDO_ASSINATURA`.** Com a etapa
nova no meio, `SIMULACAO → DOCUMENTACAO_ENVIADA` deixa de ser transição válida: manter a ação
onde estava deixaria na tela um botão que falha, e pior, um botão que atalha o fluxo que a
entrevista acabou de desenhar. Em `SIMULACAO` sobra refazer a simulação, que é o que o
correspondente de fato pode fazer enquanto o corretor não volta com o aceite.

Literalmente, em `ACOES_DA_ETAPA` (`DrizzleLeiturasDoCorrespondente.ts:91`):

- `SIMULACAO`: `['CADASTRAR_SIMULACAO']`
- `AGUARDANDO_ASSINATURA`: `['LIBERAR_FORMULARIO', 'REGISTRAR_ASSINADO', 'REGISTRAR_ENVIO']`

O `REGISTRAR_ENVIO` só é **oferecido** quando o assinado já foi registrado e a segunda leva de
documentos fechou — as duas condições que a spec de financiamento fixa para sair da etapa.
Oferecer antes seria repetir, dentro da etapa nova, o mesmo atalho que acabou de sair de
`SIMULACAO`.

**`CONFORME` não tem linha aqui, e é de propósito.** A etapa de conformidade encerra o processo
(`ETAPAS_ENCERRADAS_PROCESSO`), e a C01 lista processos **abertos**. Nada a fazer, nada a
mostrar: o processo sai da fila quando o correspondente registra a conformidade.

`AGUARDANDO_ASSINATURA` tem particularidade de fila: durante ela o processo **não espera o
correspondente** na maior parte do tempo — espera o cliente assinar e o papel voltar. Só o
último marco é dele. Por isso a linha não entra no grupo "esperam você" do indicador; ela é
espera de terceiro, como `EM_ANALISE`. Onde exatamente ela cai na ordem, e se merece indicador
próprio, fica com a task da etapa pós-simulação.

Ordem: primeiro o que espera ele (`SIMULAR`, `ENVIAR`), depois `PENDENCIA`, `EM_ANALISE`, e o
resto; dentro de cada grupo, parado há mais tempo primeiro. A tela mostra as 6 primeiras e o
total.

O subtítulo do pen dizia "priorizada por prazo da Caixa e tempo parado". **Prazo da Caixa não
existe** — não é lacuna a preencher, é promessa a tirar: a Caixa não devolve data de retorno
que o Hub capture, e a entrevista confirmou. O texto da tela passa a dizer o que a consulta faz,
que é ordenar por grupo e tempo parado.

Indicadores: esperam você (= simular + enviar, com as duas parcelas); em análise na Caixa (+ o
`naEtapaDesdeEm` mais antigo); pendências com o corretor (+ quantas estão paradas há mais de 3
dias).

### C02 · Processo — `/hub/correspondente/processos/:id`
Serve também a C04 e a C05, que são formulários sobre o mesmo processo.
- Cabeçalho: cliente, protocolo, etapa e desde quando, unidade, nome da corretora.
- Contagens das abas: documentos do cliente, simulações, retornos.
- As etapas (as mesmas da A08), cada uma com a data pela trilha e o dado do complemento:
  documentos (quantos, quem anexou por último), simulação (parcela vigente), envio (protocolo),
  análise (desde quando, dias sem retorno).
- `acoes`: o que o processo admite agora, decidido aqui a partir de `TRANSICOES` —
  `REGISTRAR_RETORNO` (em análise ou pendência), `CADASTRAR_SIMULACAO` (antes do envio),
  `CRIAR_PENDENCIA` (em análise: é um retorno de inconformidade, abre a C05 já nele),
  `REGISTRAR_ENVIO` (em `AGUARDANDO_ASSINATURA`, e só com o assinado registrado e a segunda
  leva completa), `AVANCAR_ETAPA` (só `DOCUMENTACAO_ENVIADA` → `EM_ANALISE`, a única transição
  manual que `AvancarEtapaBancaria` aceita).
- Simulações (todas, a mais recente vigente) e retornos (mais recente primeiro).
- Documentos do cliente (o mais recente de cada tipo), com id, para abrir a C03.

**A etapa era escrita como "as oito etapas" e o número deixou de valer**, com
`AGUARDANDO_ASSINATURA` entrando e três saindo de cena. A lista literal vive em
`ETAPAS_DO_PROCESSO`, e é lá que se conta.

⚠️ **`RECUSADO` é tratado como caso especial na linha do tempo** (`DrizzleLeiturasDoCorrespondente.ts:55`:
`etapaAtual === 'RECUSADO' ? 'EM_ANALISE'`, com o comentário "recusado não é um passo da linha").
Sem recusa vinda da Caixa, esse desvio some junto com a etapa.

**`CRIAR_PENDENCIA` continua existindo como ação, e passa a ser mais importante do que era.**
A entrevista mostrou que a inconformidade **não** abre pendência para o corretor sozinha: ela
chega ao correspondente, e ele decide se é coisa que o corretor resolve. Quando é dele, resolve
e registra a conformidade, e o corretor não fica sabendo. Ou seja, o automatismo de
`ETAPA_DO_RETORNO` — que hoje manda toda exigência direto para `PENDENCIA` — é que precisa sair.
A ação da tela vira o ato explícito que abre a pendência.

Não nasce usecase novo para isso: "criar pendência" já é `RegistrarRetorno` com o tipo de
inconformidade, e o front monta `financiamentos/:id/retorno?tipo=EXIGENCIA` em
`ProcessoConectada.tsx:148`. O que muda é o mapa de etapa, não a existência da ação.

**Os quatro marcos da etapa pós-simulação não aparecem nesta leitura, e vão precisar aparecer.**
Aceite do cliente, formulário liberado, entrevista e assinado recebido são a matéria-prima do
que a C02 mostraria durante `AGUARDANDO_ASSINATURA`. Nenhum existe; estão na task
[`API · Etapa pós-simulação`](https://app.clickup.com/t/86e3cunjb). Desses, só dois são ação do
correspondente — liberar o formulário e registrar o assinado —, e são os que entram em `acoes`.

### C03 / C07 · Documento — `/hub/correspondente/documentos/:id`
Tipo, cliente, nome de quem anexou, origem, enviado em, tamanho, nome do arquivo, situação,
tentativa e — quando é 2ª tentativa em diante — a data em que a anterior foi devolvida. Só
documento de cliente com processo atribuído a ele.
A abertura auditada continua sendo `GET /documentos/:id` (`ObterDocumento`), que a página chama
junto: "toda abertura vai para a auditoria" é regra do módulo `documento`, não da leitura da tela.
Aprovar, devolver e baixar usam as rotas que já existem.

**O PDF da simulação não passa por aqui, e é de propósito.** O corretor precisa mostrá-lo ao
cliente, e ele abre ou baixa direto, sem finalidade declarada e sem carimbo — só o registro na
auditoria. O documento do cliente mantém o ritual do C07. São dois caminhos de download, e a
diferença é decisão de 23/09, não esquecimento: o documento sai do ambiente controlado para ir
à Caixa, e a simulação circula entre corretor e cliente o tempo todo.

### C06 · Disponibilidade — `/hub/correspondente/disponibilidade`
`disponivel` do usuário; processos abertos dele e se é a maior carga entre os correspondentes
ativos; processos concluídos no mês (trilha) e a média dos correspondentes ativos; tempo médio
de análise (dias entre chegar a `EM_ANALISE` e sair dela, nos processos dele que já saíram);
carga de cada correspondente ativo.

🔴 **O contador de concluídos no mês perde a âncora, e a troca já tem resposta.**
`disponibilidade()` (`DrizzleLeiturasDoCorrespondente.ts:397`) conta eventos de auditoria com
`dados ->> 'etapa' = 'CONTRATO_EMITIDO'`, e essa etapa está saindo. **Passa a contar
`CONFORME`**, que é o que encerra o processo do ponto de vista dele — o contrato assinado não
serve, porque desde 23/09 ele é marco comercial e pode chegar depois, ou não chegar.

O risco de esquecer é o pior tipo: a consulta **não quebra**. Ela deixa de encontrar linha e o
número **zera em silêncio**, e um correspondente produtivo aparece com zero concluídos no mês.
Está na task de conformidade.

⚠️ **A carga ignora o estado da negociação**, e por isso soma processo órfão de negociação
cancelada. O cancelamento aprovado hoje não encerra o processo
(`AprovarSolicitacao.ts:253`), e tanto a fila (`:119`) quanto a carga (`:389`) filtram só por
`p.encerrado_em is null`. Como é a carga que o distribuidor usa para escolher o correspondente
de menor fila, o efeito não é cosmético: manda o próximo processo para quem parece cheio e não
está. Está na task de conformidade, junto com o encerramento em cascata.

### A03 e A07 recortadas
`CarteiraDeClientes` e `FilaDeProcessos` passam a aceitar `CORRESPONDENTE`; para ele, o
recorte entra na consulta, e contagens e indicadores são sobre o recorte.

## Decisões tomadas na implementação

- **Recorte da A03**: o cliente entra quando a negociação que decide a etapa dele (a mais recente
  não cancelada — a mesma que a coluna "correspondente" mostra) é do correspondente. Negociação
  cancelada com ele tira o cliente da lista.
- **Recorte da C03**: o documento entra quando o cliente tem qualquer negociação com ele; documento
  ainda `ENVIANDO` é 404. `processoId` é o processo mais recente dele para aquele cliente.
- **Corretora da C02**: o nome vem de `negociacao.corretor_id`, como nas leituras de negociação do
  administrador — não de `cliente.corretor_id`.
- **Ações por etapa**: `DOCUMENTOS_RECEBIDOS` → simular; `SIMULACAO` → **só** simular de novo;
  `AGUARDANDO_ASSINATURA` → liberar formulário, registrar o assinado e, com ele registrado e a
  segunda leva completa, registrar o envio; `DOCUMENTACAO_ENVIADA` → avançar; `EM_ANALISE` →
  retorno ou pendência; `PENDENCIA` → retorno; o resto, nenhuma. O envio mudou de etapa em
  23/09 — ver a C01.
- **Tempo médio de análise (C06)**: do primeiro evento em `EM_ANALISE` ao primeiro evento seguinte
  de outra etapa, só nos processos que já saíram da análise, arredondado em dias.
- **Maior carga (C06)**: exige ao menos um processo ativo — equipe toda zerada não acusa ninguém.
- 🔶 **"Carga" são dois números diferentes no produto, e eles podem divergir.** O da C06 sai de
  `disponibilidade()` (`DrizzleLeiturasDoCorrespondente.ts:389`) e conta **processo bancário
  vivo**. O da distribuição e da tela de equipe sai de
  `DrizzleProcessosDoCorrespondente.ts:33-36` e conta **negociação atribuída não terminal**.
  Nenhum dos dois está errado — medem coisas diferentes: um, trabalho bancário em andamento;
  o outro, trabalho atribuído, que começa antes de o processo abrir.

  Quem abrir a C06 e a tela de equipe lado a lado vai ver números diferentes para a mesma
  pessoa e achar que é bug. Não é, e a diferença cresce com o gatilho novo de atribuição, que
  alarga a janela entre atribuir e abrir o processo. Se algum dia os dois precisarem bater, a
  decisão é escolher **uma** fonte para os dois — não somar nem cruzar.
- **Documentos na C02**: a aba conta o mais recente de cada tipo; o complemento da etapa
  "Documentos recebidos" conta todo arquivo do cliente. Os dois números podem diferir.

## O que o pen mostrava e o domínio não tinha — resolvido em 23/09

Esta seção listava oito lacunas em aberto. A entrevista fechou todas. O princípio que a regia
continua valendo para o que aparecer depois: **nenhuma lacuna vira dado inventado** — sai `null`,
e a tela omite, mostra travessão ou desliga o controle.

1. **Prazo da Caixa** (C01). Não existe, e não vai existir: o texto sai da tela. Ver C01.
2. **Pré-visualização do arquivo** (C03). Continua sem rota que devolva o arquivo sem baixar e
   carimbar. O visualizador mostra a página esquemática do pen, e o download é o caminho para o
   arquivo. Único item da lista que segue em aberto, e por limitação do módulo `documento`, não
   por falta de decisão.
3. **Anexar o arquivo da Caixa** (C05). **Não precisa.** O correspondente guarda o arquivo fora
   do Hub e registra em texto o que a Caixa disse — é o mesmo princípio do módulo, em que a
   troca acontece fora. O campo desabilitado
   (`RegistrarRetorno.tsx:189`, com o `title="Ainda não disponível"`) **sai da tela**, em vez de
   continuar prometendo. Está na task
   [`Hub · Limpar o que a C01, a C05 e a C06 prometem`](https://app.clickup.com/t/86e3de9y8).
4. **Protocolo no retorno** (C05). Continua só leitura, e continua certo: o protocolo é do envio,
   não do retorno (`RegistrarRetorno.tsx:180`, `readOnly`). Não era lacuna, era o desenho.
5. **Avisar por e-mail a cada novo processo** (C06): **fica e vai ser feito.** Precisa de um tipo
   novo na fila de notificações, que já existe. **Receber fora do horário** (C06): **cai.** Não
   entra janela de horário na distribuição, e o interruptor sai da tela.
6. **Meta de tempo de análise** (C06, "meta: 15 dias"). **Cai.** Não vai para a G05 nem para
   lugar nenhum; o número medido continua aparecendo, sem meta contra a qual comparar.
7. **CPF de quem baixa** (C07, exemplo da marca d'água). `usuario` não tem CPF; a marca real leva
   nome, papel, data e o id do registro — o exemplo mostra isso. Continua como está.
8. **Registrar envio externo** (C02). Vira **formulário de verdade**. Hoje
   `ProcessoConectada.tsx:87` pede protocolo e data com `window.prompt`, que não valida data, não
   cancela direito e some se a aba perde o foco. Task própria:
   [`Hub · Formulário de registro de envio externo`](https://app.clickup.com/t/86e3de9px).
