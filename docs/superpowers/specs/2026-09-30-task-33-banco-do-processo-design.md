# 33 · API · Guardar qual banco analisa o processo — design

> Vem da decisão 12 de `2026-09-29-decisoes-da-supertask.md` ("Fica para depois: se o processo
> passar a registrar o banco…") e do P2 do N4 no anexo B (resposta ao titular afirmava "a Caixa
> Econômica Federal"). Implementação anterior do marcador: `5ffce82f` e `41c6f9ff` (#144). Linha 33
> do `docs/BACKLOG.md`.
>
> **Estado (12/10):** decidida pelo Gabriel (todas as propostas: banco no envio, os cinco bancos,
> backfill `CAIXA`, Caixa pré-escolhida, processo cancelado conta) e implementada. A migration é a
> **0070** (a 0045 da spec já estava ocupada), com `-- release: hold`: o release para e espera o
> `approve_hold` do Gabriel. Ela vai junto do deploy da API: a API de antes, sem banco, teria o envio
> recusado pelo `CHECK` do enviado sem banco. O site pode subir antes (manda o `banco`, que a API de
> antes ignora), nunca depois da API.

## Como é hoje

- **O modelo não tem banco.** `processo_caixa` guarda etapa, protocolo, `enviado_em`, quem abriu e
  as datas (`shared/db/drizzle/schema/financiamento.ts:51-79`); `ProcessoCaixaProps` é o espelho
  (`financiamento/entities/ProcessoCaixa.ts:6-16`). O banco é a Caixa por construção: o nome da
  tabela, da entidade, do leitor do PDF ("PDF da Caixa", `site/components/hub/correspondente/CadastrarSimulacao.tsx:47`).
- **O envio ao banco** (`RegistrarEnvioACaixa`, `financiamento/usecases/RegistrarEnvioACaixa.ts:13`)
  recebe `protocolo` (1 a 200) e `enviadoEm`, e audita `{ etapa, protocolo }` (`:40-45`). A tela é o
  `DialogoDeEnvio` da C02 (`site/components/hub/correspondente/DialogoDeEnvio.tsx:32-75`), com o corpo
  validado em `site/lib/hub/envioAoBanco.ts:45`. Sem nó no pen (lacuna 8 da spec da C02).
- **A resposta ao titular** (A16, pedido `COMPARTILHAMENTO`): a leitura do detalhe devolve
  `respostaSugerida: RESPOSTA_COMPARTILHAMENTO` fixa (`hub/repositories/DrizzleLeiturasDoTitular.ts:351`),
  com o marcador `[nome do banco]` (`titular/objects/textos.ts:9-18`). O `ResponderPedido` recusa com
  `RESPOSTA_SEM_NOME_DO_BANCO` (422) enquanto o marcador estiver no texto
  (`titular/usecases/ResponderPedido.ts:75-76`; `titular/handlers/internal.ts:62`), e a A16 explica o
  erro (`site/components/hub/dono/conectadas/PedidoDoTitularConectada.tsx:161-162`).
- A situação do titular já lê o processo mais recente da negociação viva, com protocolo
  (`DrizzleLeiturasDoTitular.ts:199-215`), mas só dela: negociação encerrada (entregue, cancelada)
  fica de fora.

## O que muda

### Regra

O banco é **gravado no envio ao banco**: é o momento em que os documentos do titular saem da DW
para o banco, que é o que o art. 18, VII da LGPD pergunta ("com quem compartilhamos"). Antes do envio
o processo não tem banco (`null`).

A A16 preenche a sugestão com **os bancos dos processos do titular que já foram enviados**
(`enviado_em is not null`), de qualquer negociação, viva ou encerrada, sem repetir. Sem nenhum
processo enviado, a sugestão segue com o marcador e a trava da decisão 12 continua valendo.

### Domínio (`financiamento`)

- `enums/`: `Banco` (lista fechada) e `NOME_DO_BANCO: Record<Banco, string>` com o nome por extenso
  para o titular. Proposta inicial: `CAIXA` ("Caixa Econômica Federal"), `BANCO_DO_BRASIL`
  ("Banco do Brasil"), `BRADESCO`, `ITAU` ("Itaú Unibanco"), `SANTANDER`. A lista é a pergunta 2.
- `ProcessoCaixaProps` ganha `banco: Banco | null`; `criar` nasce com `null`; `restore` recusa com
  `PROCESSO_CORROMPIDO` banco fora da lista e processo enviado sem banco (a mesma forma do check de
  protocolo, `ProcessoCaixa.ts:57-63`).
- `registrarEnvio(protocolo, enviadoEm, banco)` grava o banco (`ProcessoCaixa.ts:101-106`).

### API

- `RegistrarEnvioACaixa`: `Input` ganha `banco: z.enum(Banco)`, **obrigatório**. Audita
  `{ etapa, protocolo, banco }` (o schema da ação em `shared/auditoria/acoes.ts` ganha o campo). Sem
  código de erro novo: banco fora da lista é 400 do zod.
- `EtapaOutput`/leitura do processo (`financiamento/usecases/schemas.ts:53-54`) e a leitura da C02
  devolvem `banco` e `bancoNome` (a C02 mostra "Enviado ao Banco do Brasil · protocolo …" em vez de só
  o protocolo — ver Tela).
- `DrizzleLeiturasDoTitular`, detalhe do pedido: para `COMPARTILHAMENTO`, lê
  `select distinct p.banco from processo_caixa p join negociacao n on n.id = p.negociacao_id where
  n.cliente_id = $1 and p.enviado_em is not null` e monta a sugestão com
  `respostaDeCompartilhamento(nomes)` em `titular/objects/textos.ts`: um nome ("…compartilhados com a
  Caixa Econômica Federal, para…"), dois ou mais em lista com "e" só antes do último (a regra de
  #144, `45479a3f`), nenhum → o texto de hoje, com o marcador. O `RESPOSTA_COMPARTILHAMENTO` fica como
  o caso sem banco.
- `faltaNomearOBanco` e a trava de `ResponderPedido` **não mudam**.

### Banco

Migration `0045` (ou a seguinte livre; a `0044` é da task 32):

```sql
ALTER TABLE "processo_caixa" ADD COLUMN "banco" text;
UPDATE "processo_caixa" SET "banco" = 'CAIXA' WHERE "enviado_em" IS NOT NULL;
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_banco_check"
  CHECK ("banco" IS NULL OR "banco" IN ('CAIXA', 'BANCO_DO_BRASIL', 'BRADESCO', 'ITAU', 'SANTANDER'));
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_banco_no_envio_check"
  CHECK ("enviado_em" IS NULL OR "banco" IS NOT NULL);
```

- `text` com `CHECK`, e não `pgEnum`: acrescentar banco vira troca de check, sem `ALTER TYPE` fora de
  transação. O check escreve a lista a partir do enum do domínio, como `ETAPAS_VIVAS_PROCESSO` faz
  (`financiamento.ts:42-50`).
- O `UPDATE` assume que todo processo já enviado foi à Caixa: é verdade por construção até hoje
  (ProcessoCaixa, PDF da Caixa). **Confirmar com o Gabriel antes de aplicar** (pergunta 3).
- Ordem em produção: a API nova grava `banco` e exige no envio, então **a migration vai antes do
  deploy** desta API (o contrário do caso da task 32). Pelo `preDeployCommand` do Render
  (`render.yaml:16-17`) isso acontece sozinho; se for à mão pelo pooler, antes do merge.

### Tela

- **C02, `DialogoDeEnvio`:** campo novo "Banco" acima do "Protocolo", um `CampoDeEscolha` com os
  nomes por extenso, **pré-escolhido "Caixa Econômica Federal"** (pergunta 4). `corpoDoEnvio`
  (`site/lib/hub/envioAoBanco.ts:45`) passa a levar o banco; sem escolha, erro no campo: "Escolha o
  banco para onde a documentação foi." O subtítulo "O processo passa para documentação enviada" fica.
- **C02, cabeçalho/linha do tempo:** onde hoje aparece o protocolo, "Banco do Brasil · protocolo
  CX-123". Nada de "Caixa" fixo em texto de tela.
- **A16:** nenhuma mudança de componente; a sugestão já chega preenchida. O texto de ajuda do erro
  `RESPOSTA_SEM_NOME_DO_BANCO` fica para o caso sem processo enviado.
- **Pen:** o `DialogoDeEnvio` não tem nó (lacuna 8); a story `DialogoDeEnvio.stories.tsx` ganha o
  campo. A C02 (`D9JHcC`) mostra o protocolo no nó `eYcHu`/linha do tempo: se a linha mudar, entra na
  lista da task 36.

## Fora do escopo

- Renomear `ProcessoCaixa`/`processo_caixa`/`RegistrarEnvioACaixa` para nomes sem banco: é
  refatoração grande, sem efeito para quem usa.
- Leitor de PDF de simulação de outro banco (a C04 lê só o PDF da Caixa).
- Mais de um banco no mesmo processo (envio a dois bancos ao mesmo tempo): não existe no fluxo.
- Trocar o banco depois do envio: o envio é registrado uma vez; corrigir erro de digitação fica
  para quando aparecer (hoje o protocolo também não se corrige).

## Perguntas em aberto

1. **Quando o banco fica gravado?** Proposta: no envio (os documentos saem para o banco ali). A
   alternativa é na abertura do processo, porque a simulação já usa dados do cliente no simulador do
   banco; mas aí o correspondente escolheria o banco antes de saber para onde vai, e a sugestão ao
   titular nomearia banco que nunca recebeu documento.
2. **Lista de bancos.** Proposta: os cinco acima, fechados no enum. Lista livre (texto) aceitaria
   "caixa", "CEF", "Caixa Econômica" e a resposta ao titular sairia com o que foi digitado.
3. **Backfill `CAIXA` nos processos já enviados.** Proposta: sim; todos passaram pelo PDF da Caixa.
   Se houver processo real em outro banco em produção, corrigir à mão antes.
4. **Pré-escolher a Caixa no diálogo?** Proposta: sim, é o caso de quase todos hoje; o risco é o
   correspondente não olhar. Alternativa: sem pré-escolha, obrigando a escolher.
5. **Processo cancelado depois do envio conta na resposta ao titular?** Proposta: sim — os dados já
   foram compartilhados, e a LGPD pergunta o que aconteceu, não o que está vivo.

## Pronto quando

- **Entidade** (`Financiamento.test.ts`, antes da implementação): `registrarEnvio` grava o banco;
  `restore` recusa processo enviado sem banco e banco fora da lista.
- **Usecase** (`FinanciamentoUsecases.test.ts`): envio sem `banco` é 400; com banco, o processo
  salvo e o evento de auditoria levam o banco.
- **Leitura** (teste de integração contra o Postgres local, 5437): titular com um processo enviado
  → sugestão com "Caixa Econômica Federal" e sem marcador; com dois bancos → "a Caixa Econômica
  Federal e o Banco do Brasil" (ou o texto que a pergunta 2 fechar); sem processo enviado →
  marcador, e `ResponderPedido` segue recusando.
- **`textos.test.ts`**: `respostaDeCompartilhamento` com zero, um e dois nomes.
- **Site**: `envioAoBanco.test.ts` cobre o banco no corpo e o erro sem escolha; `DialogoDeEnvio.test.tsx`
  mostra o campo; e2e da C02 com `page.route` confere que o `POST /processos-caixa/:id/envio` leva
  `banco`.
- Migration aplicada local e em produção antes do deploy da API; `select banco, count(*) from
  processo_caixa group by 1` sem enviado com banco nulo.
- `/revisar-pr` sobre o diff.

## Tamanho e dependências

Média. Não depende de outra task; convém entrar depois da 32 só pela numeração da migration. Mexe no
`DialogoDeEnvio`, que a task 40 (validações que só a tela faz, `enviadoEm` no futuro) também toca:
combinar a ordem.
