# 35 · Hub · "Manter venda" no aviso de desistência (A01) — design

> Vem da decisão 9 de `2026-09-29-decisoes-da-supertask.md` ("Não entra agora… Fica para depois
> (task, com o Gabriel)") e do P2 do A4 no anexo B. Linha 35 do `docs/BACKLOG.md`.
>
> **Estado:** proposta, não implementada. **Só entra se o Gabriel quiser**: a decisão 7a de
> `2026-09-23-hub-sem-admin-design.md:31` diz "É aviso, não solicitação: não há fila, estado nem
> aprovação", e isto é uma decisão registrada sobre o aviso. **Dono sugerido:** Gabriel. O diálogo
> entra no pen antes do código.

## Como é hoje

- **O aviso.** Em `CONTRATO_ASSINADO` o corretor não cancela: avisa o Dono com um motivo.
  `AvisarDesistencia` (`conducao/usecases/AvisarDesistencia.ts`) só grava auditoria
  (`avisar_desistencia`, entidade `negociacao`, `dados: { etapa, motivo }`, `:55-60`); rota
  `POST /negociacoes/:id/aviso-de-desistencia` (`conducao/handlers/internal.ts:41`). A regra de
  notificação `desistenciaAvisada` avisa os Donos ativos (`shared/notificacao/regras.ts:313-327`).
- **Onde o Dono vê.** A visão geral do Dono (A01; story "D01 Visão geral", nó `GdHgq`) lista "Avisos
  de desistência" com o aviso mais recente de cada negociação **enquanto ela estiver em
  `CONTRATO_ASSINADO`** (`hub/repositories/DrizzleLeiturasDoDono.ts:38-50`, filtro `n.etapa =
  'CONTRATO_ASSINADO'` em `:48`). Cada linha leva a "Ver negociação" (`site/components/hub/dono/VisaoGeral.tsx:172-180`;
  `conectadas/VisaoGeralConectada.tsx:149-155`).
- **O que o Dono faz.** Na A06 (`dono/Negociacao.tsx`, nós `xU4S6`/`R3Y4K`) o único botão é
  "Cancelar negociação", ligado quando a situação é `CONTRATO_ASSINADO`
  (`dono/conectadas/NegociacaoConectada.tsx:111`), com o diálogo `CancelarNegociacao` e motivo
  (`:66-80`, `:119-131`). Só o Dono cancela nessa etapa (`conducao/papeis.ts`, `PAPEL_DO_DONO`).
- **O que falta.** Se o Dono conversa com o cliente e a venda segue, o aviso fica na A01 até a
  entrega (decisão 9). Também não há como dizer ao corretor que o Dono decidiu manter.
- O corretor pode reenviar o aviso quantas vezes quiser (P2 do A4, task 44); cada reenvio é um
  evento novo.

## O que muda

### Regra

- O Dono pode **manter a venda** de uma negociação em `CONTRATO_ASSINADO` que tem aviso de
  desistência pendente, com um motivo. Fica gravado como auditoria, **sem estado novo**.
- Um aviso está **pendente** quando é mais novo que o último `manter_venda` da mesma negociação.
  A A01 lista só a negociação com aviso pendente. Um aviso novo do corretor depois do "Manter venda"
  volta a aparecer.
- Cancelar continua como está; cancelar também tira o aviso (a negociação sai de `CONTRATO_ASSINADO`).

### API (módulo `conducao`)

- Usecase **`ManterVenda`** (`conducao/usecases/ManterVenda.ts`), `name = 'manter_venda'`,
  `auditoria = 'registra'`, `papeis = [PAPEL_DO_DONO]`, com o comentário `biome-ignore` no token
  `NegociacaoRepository`.
  - Input: `{ id: z.uuid(), motivo: z.string().trim().min(1).max(500) }` — o mesmo formato de
    `AvisarDesistenciaInputSchema` (`AvisarDesistencia.ts:14-17`).
  - Carrega a negociação no alcance; fora de `CONTRATO_ASSINADO` → `ETAPA_NAO_ADMITE_MANTER_VENDA`
    (409, código novo em `conducao/errors`).
  - Sem aviso pendente → `SEM_AVISO_DE_DESISTENCIA` (409): não há o que manter. Para saber, lê o
    último `avisar_desistencia` e o último `manter_venda` da negociação pela auditoria; a leitura fica
    numa porta pequena (`AvisosDeDesistencia`, Mock + Drizzle) para o teste de usecase não precisar de
    banco.
  - Audita `entidade: 'negociacao'`, `dados: { etapa, motivo }`; `shared/auditoria/acoes.ts` ganha
    `manter_venda: z.object({ etapa: z.string(), motivo: z.string() })`.
- Rota `POST /negociacoes/:id/manter-venda` em `conducao/handlers/internal.ts`, erros acima e
  `NEGOCIACAO_NAO_ENCONTRADA` como as vizinhas.
- **Notificação** (`shared/notificacao/regras.ts`): regra `vendaMantida` avisa **o corretor da
  negociação** ("O Dono manteve a venda de <cliente>: <motivo>"), levando à negociação (B08); corretor
  inativo não recebe (não há o que fazer). Proposta na pergunta 3.
- **Leitura da A01** (`DrizzleLeiturasDoDono.ts:38-50`): acrescentar ao `where`

  ```sql
  and not exists (
    select 1 from evento_auditoria m
    where m.acao = 'manter_venda' and m.entidade_id = n.id and m.em >= e.em
  )
  ```

  aplicado ao aviso mais recente (o `distinct on` já escolhe o mais recente; o filtro precisa vir
  depois dele, numa subconsulta, para um aviso antigo não reaparecer quando o novo for mantido).
- **Leitura da A06** (`GET /hub/admin/negociacoes/:id`, `hub/handlers/internal.ts:25`): devolve
  `avisoDeDesistencia: { motivo, corretor, avisadoEm } | null` com o mesmo critério, para a tela
  saber se mostra o botão.
- **Índice:** as duas consultas filtram por `acao`. Com a task 32 (`(entidade, entidade_id, em)`),
  escrever o `not exists` também com `m.entidade = 'negociacao'` para cair no índice novo. **Sem
  migration.**
- Rótulo da auditoria no site (`site/lib/hub/leituraDaAuditoria.ts`, ao lado de `avisar_desistencia`
  em `:66`): `manter_venda: { titulo: 'Venda mantida pelo Dono', tipo: … }`.

### Tela

- **A06** (`dono/Negociacao.tsx`): com aviso pendente, o cabeçalho mostra **"Manter venda"**
  (secundário, ícone `CircleCheck`) ao lado de "Cancelar negociação"; sem aviso, só o "Cancelar", como
  hoje. Acima da linha do tempo, um aviso em tom `warn`: "Marina Souza avisou em 22/09 que o cliente
  quer desistir: <motivo>." (o pen `xU4S6` já escreve isso no detalhe do passo "Contrato assinado":
  "22/09 · cliente quer desistir, avisou Marina Souza").
- **Diálogo "Manter venda"** (casca `Dialogo` do Hub, como `CancelarNegociacao`):
  - título "Manter a venda", subtítulo "<cliente> · <unidade>";
  - texto: "O aviso sai da sua visão geral e o corretor é avisado de que a venda segue. Se ele avisar
    de novo, o aviso volta.";
  - campo "O que foi combinado" (obrigatório, até 500);
  - rodapé "Voltar" + "Manter venda" (primário).
  - Erros: `SEM_AVISO_DE_DESISTENCIA` → "O aviso já foi tratado. Recarregue a página."; etapa → o
    texto de etapa que o `mensagemDoErro` da negociação já usa.
- **A01:** sem controle novo; a linha some depois do "Manter venda" (a leitura filtra). Proposta de
  não pôr o botão direto na A01 na pergunta 2.
- **Pen, antes do código:** frame novo **D06.2 · Manter venda (A06)**, clonado de `xU4S6`, com o
  botão no cabeçalho e o diálogo aberto; e o `xU4S6` ganha o botão "Manter venda". Os dois entram no
  grupo `dono` do `fidelity.config.json`, com story `parameters.fidelity = { pen }`, e a entrega fecha
  com `bun fidelity --group gerente` saindo 0.

## Fora do escopo

- Estado de "aviso tratado" em tabela, fila ou aprovação (a 7a recusou).
- Confirmação e bloqueio de reenvio do aviso pelo corretor (task 44).
- "Manter venda" pelo corretor.

## Perguntas em aberto

1. **Faz ou não?** Proposta: fazer, porque o aviso que não sai da A01 até a entrega ensina o Dono a
   ignorar o painel. Se não, fechar a task e registrar na decisão 9 que o aviso fica até a entrega.
2. **Botão na A01 ou só na A06?** Proposta: só na A06, onde o Dono vê a negociação inteira e o
   "Cancelar" ao lado; decidir sem abrir a negociação é o erro caro.
3. **Avisar o corretor?** Proposta: sim, por notificação e e-mail (a regra `negociacaoCancelada` já
   avisa o corretor quando o Dono cancela, `regras.ts:329-341`); sem isso o corretor que avisou não
   sabe que a venda segue.
4. **Motivo obrigatório?** Proposta: sim, como no cancelamento; é o registro do que foi combinado.

## Pronto quando

- **Usecase** (`ManterVenda.test.ts`, antes da implementação): Dono mantém com aviso pendente e o
  evento sai com o motivo; corretor e correspondente recebem 403 pelo `papeis`; fora de
  `CONTRATO_ASSINADO` → `ETAPA_NAO_ADMITE_MANTER_VENDA`; sem aviso, ou com aviso já mantido →
  `SEM_AVISO_DE_DESISTENCIA`; aviso novo depois do "manter" volta a aceitar.
- **Leitura** (integração, Postgres 5437): A01 lista o aviso; some depois do `manter_venda`; volta com
  um aviso novo; com dois avisos e um "manter" entre eles, só o mais novo aparece.
- **Notificação**: teste da regra `vendaMantida` (destinatário é o corretor da negociação).
- **Http** (`Conducao.http.test.ts`): rota e mapa de erros.
- **Site**: story "Manter venda" da A06 com dado fixo e `fidelity`; e2e com `page.route` (abre o
  diálogo, envia, a A06 relida sem o botão, e a A01 sem a linha); `bun fidelity --group gerente` com 0.
- `/revisar-pr` sobre o diff.

## Tamanho e dependências

Média. Depende do Gabriel (pergunta 1) e do desenho no pen. Convém depois da 32 (índice). Toca a
mesma área da 44 (aviso de desistência reenviável): combinar a ordem.
