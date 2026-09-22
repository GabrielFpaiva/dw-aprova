# Consulta de crédito — o Serasa ligado no Hub e no app

> Desenhado em 2026-09-22. Sem task no ClickUp ainda: busca por "serasa" no espaço devolve
> zero. Fecha o passo 5 da arquitetura de 2026-09-02 (`credito` com Serasa real), que foi
> pulado — `packages/api/src/credito/` nunca existiu.
> Telas consumidoras: `A14` e variantes em `design/dw-hub.pen`, e o passo de CPF do app.

## O problema

`Jornada` tem `serasaLiberou()` e `serasaBloqueou()` desde 2026-09-02, com guardas e testes.
Fora dos testes, ninguém chama os dois. Não existe cliente HTTP, porta, adapter nem
credencial: a máquina de estados foi construída inteira esperando um módulo que não veio.

A consequência passa despercebida. `BLOQUEADO_CORRETOR` é o estado de onde o `Lead` nasce, e
sem consulta ninguém chega nele sozinho. Toda a esteira de recuperação depende hoje de alguém
apertar um botão no Hub, porque o gatilho automático que a arquitetura previu está desligado.

No cadastro manual pelo Hub o problema aparece de outro jeito: o admin digita o CPF, cria o
cliente e um corretor é gasto em cima de alguém que talvez nem passe na análise.

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| Para que serve | **triar antes de gastar corretor**: o resultado decide o encaminhamento na hora do cadastro | quem passa segue para negociação, quem trava nasce como lead de recuperação |
| Quando bloqueia | **cria o cliente e abre o lead**, igual ao app | uma porta só e um fluxo só; o Hub vira outra entrada da mesma jornada, não um caminho paralelo |
| Momento da consulta | **síncrono**, com `FALHOU` gravado e fila de reconsulta | o admin precisa do resultado na tela, que é o ponto da triagem; bureau fora do ar não pode travar cadastro |
| Escopo | **Hub e app na mesma entrega** | fecha o passo 5 inteiro e evita porta usada por um lado só |
| Onde mora o provider | **`shared/credito/`**, não `credito/services/` | é o que o repo faz hoje com `EmailProvider`, `DocumentoStorage` e `Carimbador`; a spec de 02/09 dizia `services/` e o código foi por outro caminho |
| Quem aplica o resultado | **`jornada/usecases/AplicarResultadoDeCredito`** | três chamadores precisam do mesmo passo; o dono das transições é a jornada |
| Base legal | **presencial**, com confirmação registrada | a pessoa entrega o CPF na frente do admin; o registro é o que torna isso demonstrável depois |
| Reuso | **janela de 30 dias**, configurável | bureau cobra por consulta e recadastro do mesmo CPF é comum |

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

**`cliente/usecases/CadastrarCliente`** — papéis `ADMIN_GERAL` e `CORRETOR`. Numa transação:
acha ou cria o `Cliente`, inicia a jornada em `CPF_INFORMADO`, chama `ConsultarCredito` com o
autor e o consentimento, e entrega o resultado a `AplicarResultadoDeCredito` com o corretor do
formulário. CPF já cadastrado devolve o existente sem criar segundo.

**`jornada/usecases/AvaliarCreditoDaJornada`** — chamado pelo app logo depois de
`IniciarJornada`. Mesma sequência, sem dono no lead: a distribuição padrão resolve.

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
| `BLOQUEADO` | `serasaBloqueou()` → `BLOQUEADO_CORRETOR` | `AbrirLead`, com dono quando veio do Hub |
| `FALHOU` | fica em `CPF_INFORMADO` | nenhum |

Aplicar `BLOQUEADO` duas vezes para a mesma jornada não abre dois leads. A guarda existe
porque a reconsulta pode correr junto de um callback atrasado.

## Dados

Uma tabela, `consulta_serasa`:

```
id · cpf · resultado · consultada_em · valida_ate
autor_id · consentimento · tentativas · erro
```

`autor_id` é o usuário do Hub que cadastrou, e fica nulo quando a consulta nasceu do app —
ali o autor é a própria pessoa. `consentimento` é booleano: registra que o admin confirmou ter
a autorização de quem estava na frente dele. Vem sempre `true` do Hub, porque o formulário não
envia sem a confirmação, e nulo do app, onde o aceite mora nos termos.

Índice em `(cpf, valida_ate)`, que é a busca da janela. Migration nova pelo Drizzle, seguindo
as 16 existentes.

## Testes

- `ConsultarCredito`: reusa dentro da janela, consulta fora dela, falha não lança, teto
  de tempo dispara
- `AplicarResultadoDeCredito`: os três resultados, e bloqueio repetido sem segundo lead
- `CadastrarCliente`: os três resultados, CPF já cadastrado, papéis, e a corrida de duplo
  clique que o `IdentificarCliente` já trata com `insertOrFind`
- `AvaliarCreditoDaJornada`: mesmos resultados, lead sem dono
- `ReconsultarCreditoPendente`: teto de tentativas, e reconsulta bem-sucedida transicionando
- um de integração contra o Serasa real em modo `integration`, como o `EmailProvider` tem

`Jornada.test.ts` não muda: as transições estão cobertas desde 02/09.

## O que isto obriga no desenho

O `A14` desenhado em 2026-09-22 não cobre este fluxo. Duas telas faltam:

- **consulta sem resposta** — cliente criado, análise pendente, reconsulta em curso. Não é
  nenhum dos estados `A14.1` a `A14.4`.
- **`A14.3` vira dois** — "criado e liberado" e "criado, bloqueado, lead aberto na fila de
  Fulano" são desfechos diferentes e a tela hoje mostra um só.

E o formulário ganha a confirmação de consentimento, gravada junto da consulta.

Isso muda o escopo da task de implementação do `A14`, que está com outra pessoa desde
2026-09-22. Decidir se entra lá ou vira segunda leva antes de começar.

## Em aberto

- Contrato do Serasa: qual produto, qual endpoint e o que conta como bloqueio. A spec de
  02/09 marca o fornecedor como "contratado"; falta confirmar se a credencial existe.
- Teto de tentativas e intervalo da reconsulta, para caber nas regras operacionais da `G05`.
