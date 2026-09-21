# Hub · Visão do administrador — o lado de leitura

> Task: [Hub · Visão do administrador (12 telas)](https://app.clickup.com/t/86e34a8y5).
> Telas: `design/dw-hub.pen`, A01–A12, já implementadas como componentes com story em
> `packages/site/components/hub/admin/` e medidas pela régua (`bun fidelity --group admin`).
> Esta spec é a outra metade: de onde vem cada número que elas mostram.

## Decisão: uma leitura por tela, na API

As rotas que existem devolvem ids (`clienteId`, `unidadeId`, `corretorId`), sem nome, sem
contagem por estado e sem indicador. Montar uma tela do admin com elas seria N chamadas por
tela, join no navegador e — o pior — o front decidindo coisa de negócio: qual é a "etapa
comercial" de um cliente, que ação uma linha admite, como se mascara um CPF.

Então cada tela tem **um usecase `somente-leitura` que devolve a tela pronta**, no módulo
`packages/api/src/hub/` (lado de leitura do CQRS; nenhuma entidade, nenhuma escrita):

```
hub/
  repositories/   LeiturasDoHub (token) + DrizzleLeiturasDoHub — uma consulta por tela
  usecases/       um arquivo por tela, estendendo Handler, auditoria 'somente-leitura'
  handlers/       internal.ts — GET /hub/admin/<tela>
  registry.ts
```

- **Sem Mock do repositório.** A leitura *é* a consulta SQL; um mock provaria o mock. O
  registry põe `DrizzleLeiturasDoHub` nos três modos, e todo teste é contra o Postgres.
- **O back devolve dado, o front devolve texto.** Datas vêm como `Date`, dinheiro como
  string decimal, e o front formata ("há 3 h", "R$ 342.000"). O que é *regra* vem pronto:
  CPF já mascarado (LGPD), etapa comercial já reduzida, ações permitidas por linha.
- **Papéis.** `ADMIN_GERAL` em todas. `ADMIN_IMOVEIS` também em A09 e A10 (é o perfil do
  estoque).
- Listas limitadas a 50 linhas, ordenadas como o pen diz; contagens por aba são sobre o
  conjunto inteiro, não sobre a página.

## Tela a tela

`agora` é o instante da consulta. "Semana" = últimos 7 dias. "Mês" = mês civil de `agora`,
fuso `America/Fortaleza`.

### A01 · Visão geral — `GET /hub/admin/visao-geral`
| O quê | De onde |
|---|---|
| Negociações ativas | `negociacao` fora de `ETAPAS_ENCERRADAS` (a mesma régua dos índices únicos) |
| … iniciadas na semana | as mesmas, `created_at` na semana |
| Vendas no mês | `evento_auditoria` `acao = 'avancar_etapa'`, `dados.para = 'CONTRATO_ASSINADO'`, no mês |
| … detalhe | o mesmo número no mês anterior (**a "Meta: 24" do pen não tem fonte** — ver lacunas) |
| Decisões pendentes | `solicitacao` `PENDENTE`, mais antiga primeiro, com cliente, unidade atual, unidade nova, motivo, solicitante |

### A02 · Leads para recuperar — `GET /hub/admin/leads?estado=`
Fila: `lead` fora de `SEM_POSSIBILIDADE`, mais antigo primeiro. Linha: nome e CPF mascarado do
cliente, corretor da carteira (`cliente.corretor_id`), espera desde `lead.created_at`, estado.
Indicadores: leads na fila (+ criados na semana); `CONTATO_PENDENTE` (+ os parados nele há mais
de 2 dias, o "vencendo o prazo"); `RECUPERADO` com `liberado_em` no mês (+ % de recuperados entre
os que já passaram do contato). Contagem por estado.
**Motivo do bloqueio: sem fonte** — sai `null`, a tela mostra travessão.

### A03 · Clientes — `GET /hub/admin/clientes?aba=`
Carteira inteira. Etapa comercial = o passo mais avançado do cliente, do mais para o menos:
contrato assinado > pendência (processo em `PENDENCIA`) > financiamento (processo aberto) >
negociação iniciada > unidade escolhida > visita agendada > interesse recebido > sem
negociação. Unidade e correspondente vêm da negociação ativa; sem ela, do interesse mais
recente. Atualizado = o maior `updated_at` entre cliente, interesse e negociação.

### A04 · Cliente — `GET /hub/admin/clientes/:id`
Cabeçalho (nome, CPF mascarado, telefone mascarado, cliente desde), a mesma etapa comercial,
contagens das abas (interesses, documentos, visitas, eventos de auditoria do cliente), a
jornada em oito passos, corretor e correspondente, e a unidade da negociação ativa. Cada passo
alcançado traz a data (da trilha de auditoria quando é transição) e o complemento em texto, sem a
data; o último alcançado é o "atual", o resto é "futuro". Passo anterior ao atual sem rastro
(ex.: negociação sem visita registrada) conta como feito, sem data.

### A05 · Negociações — `GET /hub/admin/negociacoes?aba=`
Abas: ativas (`encerrada_em` nulo), aguardando decisão (com solicitação `PENDENTE`),
concluídas (`IMOVEL_ENTREGUE`), canceladas (`CANCELADA`). Situação da linha: troca solicitada
se há solicitação pendente; senão a etapa do processo Caixa se há processo; senão a etapa da
negociação.

### A06 · Negociação — `GET /hub/admin/negociacoes/:id`
Cabeçalho, linha do tempo, a solicitação pendente (se houver) com o efeito no estoque, e a
unidade bloqueada.

### A07 · Financiamentos — `GET /hub/admin/financiamentos?etapa=`
`processo_caixa` aberto (`encerrado_em` nulo), parado há mais tempo primeiro. Parado há =
`agora − atualizado_em`. Indicadores: abertos (+ média de dias parados dos que estão em
`EM_ANALISE`), em `PENDENCIA` (+ retornos da Caixa sem resolução), aprovados no mês (+ contratos
emitidos no mês) — os dois últimos pela trilha: todo evento do processo grava `dados.etapa`, e
conta-se o processo distinto que chegou à etapa no mês. Linha em `AGUARDANDO_TROCA` quando a
negociação tem troca pendente.

### A08 · Processo Caixa — `GET /hub/admin/financiamentos/:id`
Cabeçalho, as oito etapas com a data em que o processo chegou em cada uma (pela trilha), a
simulação mais recente e o documento mais recente de cada tipo do cliente, na ordem do enum.
Recusado não é passo da linha: o processo aparece parado na análise.

### A09 · Imóveis — `GET /hub/admin/imoveis`
Por empreendimento, contagem de unidades por `EstadoUnidade`; situação = `publicado`.
Indicadores: disponíveis (+ % do estoque), em negociação (+ reservadas), vendidas no mês
(`unidade_historico` para `VENDIDA` no mês, + vendidas no total). Unidades bloqueadas com
motivo e desde quando.

### A10 · Unidades — `GET /hub/admin/imoveis/:empreendimentoId`
Unidades do empreendimento, contagem por estado. Ação por linha, decidida aqui:
`BLOQUEADA` → liberar; `VENDIDA` → nenhuma; as demais → bloquear.

### A11 · Equipe — `GET /hub/admin/equipe?aba=`
Usuários com papel, carga (clientes na carteira para corretor, processos abertos para
correspondente), último acesso (último `evento_auditoria` do autor) e situação. **Sobrecarregado**
= correspondente com carga acima da média dos correspondentes ativos. Convites pendentes entram
como linha própria. Ações por linha, decididas aqui: quem tem carga redistribui, admin edita
permissões, desativado reativa, convite reenvia.

### A12 · Auditoria — `GET /hub/admin/auditoria?de=&ate=&autor=&papel=`
`evento_auditoria` no período, mais recente primeiro, com o nome e o papel do autor que a
própria linha guarda. É o "repositório de leitura" que a spec da auditoria deixou de fora.

## Lacunas — o que o pen mostra e o domínio não tem

Nenhuma vira número inventado: o campo sai `null` e a tela mostra travessão ou omite.

1. **Meta de vendas** (A01, "Meta: 24"). Não existe meta cadastrada em lugar nenhum.
2. **Motivo do bloqueio do lead** (A02). O resultado do Serasa não é guardado com motivo.
3. **Prazo de contato do lead** (A02, "vencendo o prazo"). Não há prazo definido; a leitura
   usa 2 dias como aproximação declarada, fácil de trocar quando o prazo existir.
