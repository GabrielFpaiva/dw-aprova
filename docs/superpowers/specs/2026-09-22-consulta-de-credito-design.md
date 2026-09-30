# Consulta de crédito — o Serasa ligado no Hub e no app

> Desenhado em 2026-09-22; revisto em 2026-09-23 pela spec `2026-09-23-hub-sem-admin-design.md`
> (o corretor cadastra, o admin sai do fluxo). Task no ClickUp: 86e3cu3de. Fecha o passo 5 da arquitetura de 2026-09-02 (`credito` com Serasa real), que foi
> pulado — `packages/api/src/credito/` nunca existiu.
> Telas consumidoras: `A14` e variantes em `design/dw-hub.pen`, e o passo de CPF do app.
>
> **Revisado pela task 58 (30/09):** o Serasa saiu do fluxo. Nenhum caminho chama mais a consulta;
> o módulo, a tabela e o provider ficam, desligados. Ver `2026-09-30-task-58-serasa-fora-do-fluxo-design.md`.

## O problema

`Jornada` tem `serasaLiberou()` e `serasaBloqueou()` desde 2026-09-02, com guardas e testes.
Fora dos testes, ninguém chama os dois. Não existe cliente HTTP, porta, adapter nem
credencial: a máquina de estados foi construída inteira esperando um módulo que não veio.

A consequência passa despercebida. `BLOQUEADO_CORRETOR` é o estado de onde o `Lead` nasce, e
sem consulta ninguém chega nele sozinho. Toda a esteira de recuperação depende hoje de alguém
apertar um botão no Hub, porque o gatilho automático que a arquitetura previu está desligado.

No cadastro manual pelo Hub o problema aparece de outro jeito: o corretor digita o CPF, cria o
cliente e segue para negociação e documentos com alguém que talvez nem passe na análise. O tempo
do corretor é o recurso caro, e a consulta existe para ele não gastá-lo com quem trava.

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| Para que serve | **triar antes de gastar o tempo do corretor**: o resultado decide o encaminhamento na hora do cadastro | quem passa segue para negociação, quem trava nasce como lead de recuperação |
| Quando bloqueia | **cria o cliente e abre o lead**, igual ao app | uma porta só e um fluxo só; o Hub vira outra entrada da mesma jornada, não um caminho paralelo |
| Momento da consulta | **síncrono**, com `FALHOU` gravado e fila de reconsulta | o corretor precisa do resultado na tela, que é o ponto da triagem; bureau fora do ar não pode travar cadastro |
| Escopo | **Hub e app na mesma entrega** | fecha o passo 5 inteiro e evita porta usada por um lado só |
| Onde mora o provider | **`shared/credito/`**, não `credito/services/` | é o que o repo faz hoje com `EmailProvider`, `DocumentoStorage` e `Carimbador`; a spec de 02/09 dizia `services/` e o código foi por outro caminho |
| Quem aplica o resultado | **`jornada/usecases/AplicarResultadoDeCredito`** | três chamadores precisam do mesmo passo; o dono das transições é a jornada |
| Base legal | **presencial**, com confirmação registrada | a pessoa entrega o CPF na frente do corretor; o registro é o que torna isso demonstrável depois |
| Reuso | **janela de 30 dias**, editável na G05 | bureau cobra por consulta e recadastro do mesmo CPF é comum; é regra própria, não o prazo de acesso ao documento |

Descartados:

- **Usecase único com parâmetro de origem (`HUB` / `APP`)**: menos repetição, mas o usecase
  passaria a decidir autor, se abre lead e para quem, por ramificação de origem no meio do
  domínio. Os dois fluxos são diferentes de verdade e o `if` esconderia isso.
- **Barramento de eventos**: não existe `shared/eventos`, e o requisito é síncrono. Construir
  um bus para depois esperar por ele em linha não paga.
- **Estado novo na `Jornada` para a consulta pendente**: obrigaria revisitar as guardas de
  `serasaLiberou()` e `liberadaPeloCorretor()` e o mapa de telas. A pendência mora na tabela.
- **Reaproveitar `IdentificarCliente` no Hub**: ele é `publico = true` e emite o token do app.
  Chamar do Hub entregaria token de cliente ao admin e auditaria como se fosse a pessoa.

## O módulo

`shared/credito/`, no formato de `shared/email/`:

```
ConsultaCreditoProvider.ts        abstrata: consultar(cpf) → ResultadoConsulta
MockConsultaCreditoProvider.ts    cenário por env: LIBERA | BLOQUEIA | FALHA
SerasaConsultaCreditoProvider.ts
CreditoErrors.ts
```

Registrado no `SHARED_REGISTRY` em `mock` e `integration`, para o teste de integração
exercitar o Serasa de verdade e o resto rodar em mock.

`packages/api/src/credito/`, no formato dos outros agregados:

```
entities/ConsultaSerasa.ts
enums/ResultadoConsulta.ts        LIBERADO | BLOQUEADO | FALHOU
repositories/                     ConsultaSerasaRepository, Drizzle, Mock
usecases/ConsultarCredito.ts
errors/ handlers/ registry.ts
```

`ConsultarCredito` consulta, grava e devolve. Não conhece `jornada` nem `lead`. Antes de
chamar o provider procura consulta válida para o mesmo CPF dentro da janela e reusa. Reuso
devolve o mesmo formato de resultado e não grava linha nova: para quem chamou, consultar e
reusar são indistinguíveis, e o resultado segue para `AplicarResultadoDeCredito` dos dois
jeitos. Linha `FALHOU` nunca é reusada.

Falha de bureau **não lança**, seguindo `shared/notificacao/despacho.ts`: teto de tempo, erro
vira linha `FALHOU`, e a rotina reconsulta. Erro de programação continua subindo.

## As três portas

**`cliente/usecases/CadastrarCliente`** — o usecase já existe, com o ponto de entrada marcado no
`handle`. Os papéis ficam `[ADMIN_GERAL, CORRETOR]` como estão, sem papel novo, até a fase 2 de
hub-sem-admin. O responsável é o corretor autenticado: para o `CORRETOR`, o `corretorId` sai do
input. Só o `ADMIN_GERAL` ainda o informa, até a fase 2. A entrada ganha `consentimento: true`
opcional, exigido só com bureau configurado (decisão B, ver "Sem credencial do Serasa"): a caixa
que o envia chega com a `A14` (task 86e3cugk4).

Numa transação: cria o `Cliente`, inicia a jornada em `CPF_INFORMADO`, chama `ConsultarCredito`
com o autor e o consentimento, e entrega o resultado a `AplicarResultadoDeCredito` com o corretor
responsável. CPF já cadastrado continua `CLIENTE_JA_CADASTRADO`, decidido pelo `insertOrFind`,
porque é um estado próprio da `A14`.

**`jornada/usecases/AvaliarCreditoDaJornada`** — chamado pelo app logo depois de
`IniciarJornada`. Mesma sequência. O lead nasce com o corretor responsável do cliente quando há
um (código de corretor). Enquanto a distribuição automática da fase 2 não existe, o cliente do app
sem código fica sem responsável e o lead segue a regra atual.

A consulta fica fora do `IniciarJornada` de propósito. O comentário do `IdentificarCliente`
registra que juntar passos muda o contrato do agregado, e que a decisão é de quem constrói o
app.

**`rotina/usecases/ReconsultarCreditoPendente`** — na forma de `RodarReenvio`: pega as
`FALHOU` com tentativas abaixo do teto e intervalo vencido, reconsulta e aplica o resultado.
Entra no `pg_cron` atrás do mesmo token das outras rotinas.

## `AplicarResultadoDeCredito`

Um passo, três chamadores, uma escrita só:

| Resultado | Jornada | Lead |
|---|---|---|
| `LIBERADO` | `serasaLiberou()` → `PODE_CONTINUAR` | nenhum |
| `BLOQUEADO` | `serasaBloqueou()` → `BLOQUEADO_CORRETOR` | abre, com o corretor responsável |
| `FALHOU` | fica em `CPF_INFORMADO` | nenhum |

O lead é aberto pela entidade `Lead` e pelo repositório (`insertOrFind`), com auditoria própria.
**Não** pelo usecase `AbrirLead`: os papéis e o alcance dele barram o app e a rotina, que também
chamam este passo.

Aplicar `BLOQUEADO` duas vezes para a mesma jornada não abre dois leads. A guarda existe
porque a reconsulta pode correr junto de um callback atrasado.

## Notificações

- Bloqueio vindo do app ou da rotina avisa o corretor responsável, e reconsulta resolvida
  (`FALHOU` → `LIBERADO` ou `BLOQUEADO`) também. O recurso quando o responsável está inativo é o de
  `responsavelOuAdministradores` (`shared/notificacao/regras.ts`).
- `BLOQUEADO` no Hub não gera aviso: o corretor está na tela e vê o desfecho ali.
- O corretor vê só o desfecho: liberado, bloqueado ou pendente. Nada do bureau vai para a tela.
- Liberar à mão um cliente bloqueado (`LiberarContinuacao`) continua sem aprovação, com motivo
  obrigatório.

## Dados

Uma tabela, `consulta_serasa`:

```
id · cpf · resultado · consultada_em · valida_ate
autor_id · consentimento · tentativas · erro
```

`autor_id` é o usuário do Hub que cadastrou, e fica nulo quando a consulta nasceu do app —
ali o autor é a própria pessoa. `consentimento` é booleano: registra que o corretor confirmou ter
a autorização de quem estava na frente dele. Vem sempre `true` do Hub, porque com o bureau
configurado o cadastro recusa quem não confirma (`CONSENTIMENTO_OBRIGATORIO`), e nulo do app, onde o
aceite mora nos termos. Sem bureau configurado não há consulta, e o consentimento é opcional: a caixa
de confirmação da `A14` chega com a task da tela (86e3cugk4), e até lá o cadastro grava na auditoria
se ele veio. Uma nova tentativa sobre uma `FALHOU` que traz autor ou consentimento os grava por
cima (a `FALHOU` aberta pelo app e reconsultada por um cadastro do Hub do mesmo CPF passa a mostrar
o corretor); a que vem sem eles, como a da rotina, não apaga o que já estava.

Índice em `(cpf, valida_ate)`, que é a busca da janela. Migration nova pelo Drizzle, gerada
com o drizzle-kit e nunca à mão: a `0029_consulta_de_credito`, gerada depois do rebase sobre a
integração de 24/09 (G05 e pedidos do titular vão até a `0028`). O agendamento da reconsulta, que o
kit não gera, é a `0030_cron_reconsulta_de_credito` (`generate --custom`, no formato da `0021`).

Retenção e LGPD:

- `consulta_serasa` fica enquanto a jornada viver.
- Na eliminação do titular, as linhas do CPF saem; no pedido de acesso, entram. Nenhum dos dois
  está implementado: o `titular/` só registra o pedido e a resposta (ver "Em aberto").
- A auditoria não leva CPF em `dados`.

## Testes

- `ConsultarCredito`: reusa dentro da janela, consulta fora dela, falha não lança, teto
  de tempo dispara
- `AplicarResultadoDeCredito`: os três resultados, e bloqueio repetido sem segundo lead
- `CadastrarCliente`: os três resultados, CPF já cadastrado, papéis, responsável = corretor
  autenticado, consentimento exigido só com bureau configurado, e a corrida de duplo clique que o `insertOrFind` trata
- `AvaliarCreditoDaJornada`: mesmos resultados, lead com o responsável quando há código de
  corretor e pela regra atual quando não há, aviso ao corretor no bloqueio
- `ReconsultarCreditoPendente`: teto de tentativas, e reconsulta bem-sucedida transicionando
  e avisando o corretor
- um de integração contra o Serasa real em modo `integration`, como o `EmailProvider` tem —
  com `skip` enquanto não houver credencial

`Jornada.test.ts` não muda: as transições estão cobertas desde 02/09.

## Sem credencial do Serasa

Decisão A do produto, em 24/09: enquanto a credencial do Serasa não existe, produção não pode
deixar todo cadastro do Hub pendente para sempre.

- **Hub e app ficam como hoje.** O Hub cadastra o cliente `HUB` sem jornada e sem consulta
  (`resultado: null`), e o corretor segue pelo "Abrir lead" manual. O app fica em
  `CPF_INFORMADO`, na tela de análise, sem gravar consulta. A rotina volta zerada, sem tentar.
- **Consentimento só com bureau configurado** (decisão B, 24/09). A caixa de consentimento da
  `A14` ainda não existe (task 86e3cugk4) e o site não a manda. Com bureau configurado, cadastro
  do Hub sem consentimento é `CONSENTIMENTO_OBRIGATORIO`, antes de ir ao bureau; sem bureau o
  cadastro segue como hoje, e a auditoria grava `consentimento` como veio (`true` ou `false`).
  Quando a caixa entrar, a exigência pode deixar de depender do bureau.
- **A consulta liga quando duas coisas existem:** `SERASA_*` no ambiente **e** o `consultar` do
  adaptador escrito. `SHARED_REGISTRY.real` já escolhe `SerasaConsultaCreditoProvider` se
  `SERASA_CLIENT_ID` existe, como o push faz com o FCM, mas a classe fica em
  `configurado = false` até o `fetch` do contrato chegar — a credencial sozinha não liga nada, e
  ligar sem o `fetch` deixaria todo cadastro em `FALHOU`. A decisão mora em
  `ConsultaCreditoProvider.configurado`, sem flag à parte.
- **Quem foi cadastrado antes fica sem jornada.** Nada migra: o cliente do Hub criado sem bureau
  segue pelo ramo "cliente HUB sem jornada" do `AbrirLead` e do `LiberarContinuacao`.

## O que isto obriga no desenho

O `A14` desenhado em 2026-09-22 não cobre este fluxo. Os `A14.x` são redesenhados já na versão
do corretor, sem seletor de corretor (task do Gabriel 86e3cugk4). Duas telas faltam:

- **consulta sem resposta** — cliente criado, análise pendente, reconsulta em curso. Não é
  nenhum dos estados `A14.1` a `A14.4`.
- **`A14.3` vira dois** — "criado e liberado" e "criado, bloqueado, lead aberto na fila de
  Fulano" são desfechos diferentes e a tela hoje mostra um só.

E o formulário ganha a confirmação de consentimento, gravada junto da consulta.

As telas ficam fora desta task: entram na implementação do `A14` (86e3an9t9).

## Em aberto

Implementado nesta branch: a porta `ConsultaCreditoProvider`, o agregado `credito/` completo
(entidade, repositório, `ConsultarCredito`), o passo único `AplicarResultadoDeCredito`, os três
chamadores (Hub, app, `pg_cron`) e o aviso `CONSULTA_DE_CREDITO`. O que segue pendente:

- **Contrato do Serasa:** produto, endpoint, credencial e o que conta como bloqueio. Uma busca
  em 23/09 (repo, histórico do git, e-mail, Drive, Notion) não achou nada além da palavra
  "contratado" na spec de 02/09. O ClickUp do DW não pôde ser lido. Até haver resposta,
  `SerasaConsultaCreditoProvider` fica só como o lugar do contrato — exige a credencial no
  construtor, declara `configurado = false` e recusa toda consulta com
  `CONTRATO_DO_SERASA_PENDENTE`. Sem a credencial, `real` usa `ConsultaCreditoNaoConfigurada`
  (ver "Sem credencial do Serasa") e nunca recebe o mock. O teste de integração do Serasa fica em
  `skip` sem credencial.
- **O `fetch` do Serasa precisa aceitar `AbortSignal`.** Quando o `consultar` for escrito, ele
  recebe um `AbortSignal` e o repassa ao `fetch`, e o `comLimite` do `ConsultarCredito` aborta a
  requisição ao estourar o tempo. Hoje o limite só para de esperar: a promessa do bureau segue
  viva, a conexão continua aberta, e a consulta pode ser cobrada depois de já gravada como
  `FALHOU` (`SEM_RESPOSTA`).
- **Colunas da G05 para as constantes:** teto de tentativas (5), intervalo entre tentativas (1 h),
  janela de reuso (30 dias) e frequência do `pg_cron` (30 min) estão em constantes de
  `credito/regras.ts`, como `despacho.ts` faz com o reenvio de e-mail. Viram colunas de
  `regra_operacional` quando a G05 entrar na `main` — uma coluna por regra, e só entra o que
  algum código lê.
- **Eliminação e cópia de `consulta_serasa` no `titular/`:** o módulo `titular/` já está na
  branch de integração, mas só registra o pedido do titular (inclusive `ELIMINACAO`) e a resposta
  em texto que o atendente escreve — não apaga, não anonimiza e não exporta dado de tabela
  nenhuma, e não conhece `consulta_serasa`. A eliminação destas linhas e a inclusão delas na
  cópia seguem pendentes lá; hoje é trabalho manual de quem atende o pedido. Atenção ao integrar: o
  CHECK `consulta_serasa_cpf_so_digitos` e o `ConsultaSerasa.restore` (que valida o CPF)
  recusam um valor fake sobrescrevendo a coluna — a anonimização precisa apagar a linha ou
  tornar a coluna nula, não trocar o CPF por um placeholder.
- **Termo de uso do app:** falta citar o bureau (Serasa) como fonte da consulta de crédito no
  termo que o cliente aceita ao informar o CPF.
- **Duplo envio do mesmo CPF no Hub pode pagar o bureau duas vezes.** Os dois pedidos passam pela
  checagem de reuso antes de qualquer um gravar, e os dois consultam. A trava por CPF só
  serializa a gravação, depois da rede. Aceito: é raro, e travar antes da rede seguraria uma
  transação durante a consulta.
- **Sign-off jurídico da retenção:** a janela de reuso de 30 dias e o prazo de guarda de
  `consulta_serasa` ainda não passaram por validação jurídica formal.
