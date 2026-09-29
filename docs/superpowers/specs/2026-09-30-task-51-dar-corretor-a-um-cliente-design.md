# 51 · Hub · Dar corretor a um cliente — design

> Veio da decisão 2 das decisões pendentes da supertask (`2026-09-29-decisoes-da-supertask.md`,
> "Fica para depois"): o Dono só transfere a carteira inteira de um corretor; se o "CPF já cadastrado
> fora da sua carteira. Fale com o Dono." virar rotina, falta a ação de dar corretor a um cliente, na
> A04 do Dono. Registrado em `docs/BACKLOG.md:175`.
>
> **Proposta, não implementada. Só entra se o Gabriel e o P.O. quiserem** (ver "Decisão de produto").
> Dono sugerido: Gabriel (API) e quem pegar Hub para a tela.
> Referências de linha da `origin/main` em `dd3dd749`.

## Como é hoje

### Quem tem corretor, e como muda

- Todo cliente tem corretor (Hub sem admin, decisão 5, `2026-09-23-hub-sem-admin-design.md:28`). O
  cadastrado no Hub fica com quem cadastrou; o do app, com o do link ou o de menor carga
  (`EscolherCorretor`), e o antigo sem corretor ganha um na próxima vez que abre o app
  (`api/src/cliente/usecases/IdentificarCliente.ts:37-40,66-75`, com `atribuirCorretorSeVazio`).
- O corretor só vê a própria carteira; o CPF de outro corretor, ou de cliente sem corretor, dá 409
  `CLIENTE_FORA_DA_CARTEIRA` e a tela diz "Fale com o Dono" (`site/lib/hub/cadastroDeCliente.ts:114`;
  decisão 2).
- **A única troca de corretor é a carteira inteira:** `POST /equipe/:id/carteira`
  (`api/src/equipe/handlers/internal.ts:78`, `TransferirCarteira`, só `DONO`), também chamada ao
  desativar com destino (`DesativarUsuario.ts`). Ela move, numa transação
  (`equipe/repositories/DrizzleCarteiraDoCorretor.ts:82-110`):
  - `cliente.corretor_id` de todos os clientes da origem;
  - `negociacao.corretor_id` das negociações não encerradas (o correspondente fica);
  - `interesse.corretor_id` dos interesses vivos;
  - `visita.corretor_id` das visitas `AGENDADA`.
  Audita `transferir_carteira` com os nomes e as contagens (`TransferirCarteira.ts:96-101`,
  `shared/auditoria/acoes.ts:92`), e a A12 mostra "Carteira transferida"
  (`site/lib/hub/leituraDaAuditoria.ts:74`). Não notifica ninguém (não há regra em
  `shared/notificacao/regras.ts` para ela; conferido).

### A tela

A A04 do Dono (`site/components/hub/dono/Cliente.tsx`) é a mesma tela da B16 e do admin antigo. O
desenho do admin **já tem** "Trocar corretor" no cabeçalho (`:112-116`, ícone `UserRoundCog`) e o painel
"Quem cuida" com pessoas trocáveis (`:172-177`, `trocavel`); para o Dono os dois estão desligados
(`props.doDono`), pela decisão 11 do Hub sem admin ("o Dono vê todos os clientes, só leitura… as únicas
ações dele sobre cliente são a 7a e a 12", `:35`). A story da D05 registra isso
(`dono/Clientes.stories.tsx:22`).

## Decisão de produto (antes do código)

Dar corretor a um cliente é **uma terceira ação do Dono sobre cliente**, e a decisão 11 diz que ele tem
duas. É emenda à decisão 11, do P.O. A decisão 10 já põe "redistribuição" com o Dono, e a
transferência da carteira é redistribuição; esta é a mesma coisa com um cliente só. Sem o ok, a task
fica parada, e a regra de hoje segue: o Dono transfere a carteira inteira ou nada.

## O que muda (se aprovado)

### API

Usecase `TrocarCorretorDoCliente` em `api/src/equipe/usecases/` (junto da `TransferirCarteira`, que é
de onde vem o repositório):

```ts
export const TrocarCorretorDoClienteInputSchema = z.object({
	/** O cliente, pelo caminho (`/clientes/:id/corretor`). */
	id: z.uuid(),
	corretorId: z.uuid(),
	/** Fica na auditoria, como na troca de unidade (decisão 8). */
	motivo: z.string().trim().min(1).max(500),
})
export const TrocarCorretorDoClienteOutputSchema = z.object({
	movidos: z.object({ negociacoes: z.number(), interesses: z.number(), visitas: z.number() }),
})
```

- `papeis = [DONO]`, `auditoria = 'registra'`, `name = 'trocar_corretor_do_cliente'`.
- Rota: `PATCH /clientes/:id/corretor` em `equipe/handlers/internal.ts`, com
  `erros: { CLIENTE_NAO_ENCONTRADO: 404, DESTINO_INVALIDO: 422, MESMO_CORRETOR: 409 }`.
- Regras:
  - trava o cliente (`FOR UPDATE`) e o corretor de destino, na ordem do id, como `transferirCarteira`
    (`TransferirCarteira.ts:37-44`), para não cruzar com uma transferência de carteira em andamento;
  - destino tem que ser corretor ativo (`DESTINO_INVALIDO`, o mesmo código e os mesmos `detalhes` da
    carteira, que a tela já traduz em `mensagemDoErroDaEquipe`);
  - cliente já com esse corretor → `MESMO_CORRETOR` (409), para o Dono não gravar evento vazio;
  - **cliente sem corretor** entra também: é o caso que motivou a task (o "fale com o Dono" do CPF sem
    corretor);
  - move, **só deste cliente**, o mesmo que a carteira move: `cliente.corretor_id`, a negociação não
    encerrada, os interesses vivos e as visitas agendadas. O correspondente e o processo ficam.
- Repositório: `CarteiraDoCorretor.transferirCliente(clienteId, destinoId, tx)`, no Mock e no Drizzle,
  com as mesmas quatro atualizações filtradas por `cliente_id` (as quatro tabelas têm a coluna:
  `schema/cliente.ts`, `negociacao.ts`, `interesse.ts:34`, `visita.ts:39`).
- Auditoria: `trocar_corretor_do_cliente` em `shared/auditoria/acoes.ts`, com
  `{ deId, deNome, paraId, paraNome, motivo, ...movidos }`, entidade `cliente`, `clienteId` preenchido
  (entra no histórico do cliente e na A12). Rótulo na A12: "Corretor do cliente trocado".
- **Sem migration para a ação em si**: `evento_auditoria.acao` é `text` (`schema/auditoria.ts:31`), e as
  colunas já existem. A notificação abaixo, se entrar, pede uma.

### Notificação

Proposta: o corretor novo recebe um aviso (`CLIENTE_RECEBIDO`, tipo novo em
`shared/notificacao/regras.ts`, destinatário `responsavelOuDonos(paraId)`): "Você recebeu o cliente
<nome>. <motivo>". O antigo não é avisado (pergunta 2). O tipo é `pgEnum('tipo_notificacao', …)`
(`schema/notificacao.ts:12`), então tipo novo pede migration, gerada pelo `drizzle-kit generate`:

```sql
ALTER TYPE "public"."tipo_notificacao" ADD VALUE 'CLIENTE_RECEBIDO';
```

Ela vai à mão em produção pelo pooler, **depois** do deploy de uma API que ainda não grava o tipo
novo (regra da supertask). Sequência: (1) PR com a migration e o usecase **sem** a regra de
notificação; (2) aplicar a migration; (3) PR que liga a regra. Alternativa sem migration: reusar um
tipo existente (pergunta 2), e o preço é a preferência de e-mail do corretor não separar este aviso.

### Tela (A04 do Dono)

- O "Trocar corretor" do cabeçalho (`Cliente.tsx:112-116`) volta a aparecer para o Dono, com o mesmo
  rótulo e ícone do pen. Desabilitado, com dica, quando não há outro corretor ativo ("Não há outro
  corretor ativo na equipe.").
- Abre um diálogo no molde do "Desativar corretor com destino" (`dono/DesativarCorretor.tsx`), que já
  escolhe um corretor da equipe: título "Trocar o corretor de <nome>", campo de escolha com os
  corretores ativos menos o atual, campo "Motivo (fica na auditoria)", nota "A negociação aberta, os
  interesses e as visitas agendadas deste cliente passam para o corretor escolhido. O correspondente
  continua o mesmo.", primário "Trocar corretor".
- Sucesso: fecha com a tela relida (lição do item 61 do anexo B) e aviso verde "<Cliente> agora é da
  carteira de <corretor>.".
- O "Quem cuida" segue só leitura para o Dono (a ação é uma, no cabeçalho).
- **Pen:** o diálogo não existe no pen. Pela regra do Hub sem admin ("os diálogos novos entram no pen
  antes do código"), desenhar antes.

## Fora do escopo

- Trocar o **correspondente** de um processo só (a redistribuição de processos já existe, em lote).
- O corretor pedir o cliente ao Dono pela tela (seria solicitação, que a decisão 12 diz ser só uma).
- Pedidos de acesso a documento (`PedirLiberacaoDeAcesso`) pendentes do corretor antigo: a
  transferência da carteira também não mexe neles; se incomodar, é task à parte.

## Perguntas em aberto

1. **O P.O. emenda a decisão 11?** Proposta: sim, se o "fale com o Dono" aparecer mais de uma vez por
   semana no uso real; senão, a task fica no backlog como está.
2. **Quem é avisado, e com que tipo?** Proposta: o corretor novo, sim (senão ele descobre o cliente
   por acaso na carteira), com o tipo novo `CLIENTE_RECEBIDO` e a migration acima; o antigo, não
   (perdeu o acesso, e o motivo fica na auditoria). Se o Gabriel não quiser migration agora, a primeira
   versão sai sem aviso, como a transferência da carteira.
3. **Motivo obrigatório?** Proposta: sim, como na troca de unidade (decisão 8) e no cancelamento: é
   o registro de por que o cliente mudou de mãos.
4. **Negociação com contrato assinado** (a venda já feita) passa para o corretor novo? Proposta: sim,
   é o que a carteira faz (só as encerradas ficam); comissão não é assunto do sistema.

## Pronto quando

- **Teste de usecase primeiro** (`TrocarCorretorDoCliente.test.ts`, Mock): move cliente, negociação
  viva, interesses vivos e visitas agendadas só daquele cliente; não mexe em negociação encerrada nem
  em outros clientes do mesmo corretor; destino inativo ou não corretor → `DESTINO_INVALIDO`; mesmo
  corretor → `MESMO_CORRETOR`; cliente sem corretor recebe; corretor e correspondente recebem 403; grava
  a auditoria com nomes e motivo.
- **Contrato do repositório** (Mock e Drizzle, contra o Postgres local na 5437):
  `transferirCliente` com as contagens certas.
- **Corrida** (no molde de `DesativarUsuario.corrida.test.ts`): troca de um cliente ao mesmo tempo que
  a transferência da carteira do corretor dele termina com o cliente num corretor ativo só.
- **HTTP:** a tabela de papéis da rota nova.
- **Site:** teste de lib da mensagem de erro e do aviso; e2e com `page.route` na A04 do Dono: abrir,
  escolher, motivo vazio desliga o primário, trocar, aviso e "Quem cuida" relido.
- A12 mostra o evento com o rótulo novo (teste de `leituraDaAuditoria`).

## Tamanho e dependências

**Média.** Um usecase, um método de repositório, uma rota, um diálogo e o pen. Depende da decisão do
P.O. (pergunta 1) e do diálogo no pen. Convém depois da 46 (o diálogo novo nasce com o hook de foco).
