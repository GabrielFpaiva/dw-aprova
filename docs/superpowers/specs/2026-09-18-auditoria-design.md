# Auditoria — `EventoAuditoria` append-only

> Desenhado em 2026-09-18, implementado em 2026-09-20. Task:
> [API · Auditoria: EventoAuditoria append-only](https://app.clickup.com/t/86e34a8w1), parte 1 de 3
> da antiga "Auditoria, notificações e rotinas periódicas".
> Contexto: `docs/dw-hub-wireframe-map.md` (tela A12 e a aba 24, histórico do cliente),
> `packages/api/src/shared/db/drizzle/schema/documento.ts` e a migration 0010.

## O problema

A API mudava estado em 48 ações e só quatro deixavam rastro: `redistribuicao`,
`lead.motivo_liberacao`, `evento_documento` e `acesso_documento` — cada um num formato, criados
"enquanto `EventoAuditoria` não existe". O resto não registrava nada. Evento não gravado não se
recupera: quando a tela A12 existir, o passado que ela não mostra está perdido.

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| O que gera evento | **toda escrita** | a aba de histórico do cliente (tela 24) fica completa; o que ficasse de fora não volta |
| Rastros existentes | **mantidos, e passam a emitir evento também** | regras de negócio leem essas tabelas (`acesso_documento` decide acesso); nada é migrado nem apagado |
| Como o usecase grava | **o usecase grava na transação da ação; o `Handler` obriga e confere** | com dezenas de usecases e as telas trazendo mais, esquecer tem de ser erro, não descuido |

Descartados: chamada sem nenhuma garantia (o próximo usecase esquece) e trigger por tabela (o
banco não sabe quem agiu nem qual ação — "liberou continuação" vira "UPDATE em lead").

## A tabela `evento_auditoria` (migration 0014)

| Coluna | Tipo | Para quê |
|---|---|---|
| `id` | uuid | chave |
| `acao` | text, não nulo | o `name` do usecase, em snake_case |
| `autor_tipo` | enum `USUARIO` · `CLIENTE` · `SISTEMA` | quem agiu |
| `autor_id` | uuid, anulável | usuário ou cliente; nulo em `SISTEMA` |
| `autor_nome`, `autor_papel` | text, anuláveis | cópia do momento — sobrevive à saída da pessoa (comentário de `usuario.ts`) |
| `entidade`, `entidade_id` | text, uuid | o agregado que a ação mudou |
| `cliente_id` | uuid, anulável | alimenta a aba de histórico do cliente; nulo em ação sem cliente |
| `dados` | jsonb, não nulo | o que a ação decide e a linha da entidade não conta sozinha |
| `em` | timestamptz, `now()` | quando |

- **Append-only de verdade:** trigger `evento_auditoria_append_only` com a função
  `bloquear_alteracao_append_only()` da migration 0010 — barra `UPDATE`/`DELETE` de qualquer
  role, `postgres` incluído. O `REVOKE` fica como defesa em profundidade, como no documento.
- **Sem FK** em `autor_id`, `entidade_id` e `cliente_id`: a auditoria sobrevive a qualquer remoção.
- Índices `(cliente_id, em)` para a aba 24 e `(em)` para a A12. RLS ligada, sem policy.

## O mecanismo

> **Revisado durante a implementação.** O desenho aprovado abria uma transação em volta do
> `handle` inteiro. Isso prenderia conexão do Postgres durante chamada de rede — o que
> `BaixarDocumento`, `ConfirmarAnexo`, `IniciarAnexo` e `EnviarDocumentoDoOnboarding` evitam de
> propósito, com transações curtas. O evento passou a entrar na transação curta do próprio usecase.

**No `Handler`:**

- `abstract readonly auditoria: 'registra' | 'somente-leitura'`. Usecase novo não compila sem escolher.
- `protected async auditar(tx, ctx, { entidade, entidadeId, clienteId, dados, autorUsuarioId? })`
  grava **na hora**, na transação `tx` em que a ação é escrita — ação e evento caem ou ficam
  juntos. O tipo amarra `dados` ao formato da ação do usecase, pelo `name` literal.
- `auditar` num usecase `'somente-leitura'` lança `AUDITORIA_FORA_DE_ESCRITA`.
- O `execute` de um `'registra'` abre um registro por execução (`ctx.registroDeAuditoria`, nunca
  herdado por usecase aninhado) e, no fim, lança `AUDITORIA_NAO_REGISTRADA` se ficou em zero.
  **É o alarme, não a garantia:** a ação já está gravada e não é desfeita. A garantia é o campo
  abstrato, o teste de cada usecase e a guarda de cobertura.

**O autor sai do `ctx`, nunca da entrada:**

| Contexto | `autor_tipo` | `autor_id` | nome / papel |
|---|---|---|---|
| `ctx.usuario` | `USUARIO` | id do usuário | nome lido de `usuario` na gravação; papel da sessão |
| `ctx.clienteId` | `CLIENTE` | o cliente | nulos |
| usecase `publico` com `autorUsuarioId` (aceitar convite) | `USUARIO` | o usuário que nasce na ação | lidos de `usuario`, na mesma transação |
| usecase `publico` sem identidade | `CLIENTE` | o `clienteId` do evento | nulos |
| nenhum dos anteriores | `SISTEMA` | nulo | nulos |

**Transação em memória.** O `MockEstoqueRepository` roda sem Postgres (é o ponto do teste
"restaura estado e histórico se a gravação falhar, sem PostgreSQL") e passava `{}` como transação.
Agora passa `transacaoEmMemoria()`, com marca própria; recebendo-a, `gravarEventos` guarda o evento
em `eventosEmMemoria`. Só Mock cria a marca, então nada cai em memória por engano em produção.

## O catálogo

O formato exato de cada `dados` está em `shared/auditoria/acoes.ts`, que é a fonte.

| Módulo | Ações auditadas | `entidade` |
|---|---|---|
| cliente, jornada | `identificar_cliente` (`{ novo }`), `iniciar_jornada` | cliente, jornada |
| lead | `abrir_lead`, `registrar_contato`, `liberar_continuacao` (`{ motivo }`), `encerrar_sem_possibilidade` | lead |
| interesse | `registrar_`, `avancar_`, `encerrar_interesse` | interesse |
| negociação | `iniciar_negociacao`, `avancar_etapa` (`{ de, para }`) | negociacao |
| solicitação | `abrir_`, `aprovar_`, `recusar_` (`{ motivo }`), `cancelar_solicitacao` | solicitacao |
| equipe | `convidar_usuario`, `aceitar_convite`, `editar_permissoes`, `desativar_usuario`, `definir_disponibilidade`, `redistribuir_processos` | usuario / convite |
| documento | `iniciar_anexo`, `confirmar_anexo`, `enviar_`/`confirmar_documento_do_onboarding`, `aprovar_`/`devolver_documento`, `obter_documento` (abertura), `baixar_documento` | documento |
| financiamento | `abrir_processo_caixa`, `avancar_etapa_bancaria`, `registrar_envio_a_caixa`, `registrar_simulacao`, `registrar_retorno`, `resolver_pendencia`, `registrar_contrato_assinado` | processo_caixa |
| estoque | `criar_`/`editar_`/`publicar_`/`ocultar_empreendimento`, `criar_`/`editar_`/`bloquear_`/`liberar_unidade` | empreendimento / unidade |
| visita | `agendar_`, `reagendar_`, `cancelar_visita`, `registrar_desfecho_da_visita` | visita |

**Regras e ajustes que a implementação fixou:**

- **Nada sensível em `dados`:** nem senha, nem token, nem CPF. O texto livre do retorno da Caixa
  também não entra — fica no próprio retorno.
- **Pedido repetido que não muda estado é auditado com `retomada: true`:** `iniciar_anexo` e
  `confirmar_documento_do_onboarding` são idempotentes, e a repetição é um pedido que aconteceu.
- **Dois usecases são `'somente-leitura'`, apesar do nome:** `escolher_correspondente` (só sorteia;
  quem grava a atribuição é `iniciar_negociacao`) e `pedir_liberacao_de_acesso` (só chama
  `AbrirSolicitacao`, que já audita — auditar os dois duplicaria a linha na A12).
- **`recusar_` e `cancelar_solicitacao`** ganharam `NegociacaoRepository` para achar o cliente;
  **o financiamento** ganhou `carregarProcessoDoCliente`, pela negociação que a checagem de alcance
  já carregava; **o estoque** ganhou `EmpreendimentoRepository.withTransaction`.
- **Os nomes do `financiamento` passaram para snake_case** (`RegistrarRetorno` → `registrar_retorno`).
  O `name` só aparecia no detalhe de `NAO_AUTORIZADO`.
- `AvancarEtapa.peloFinanciamento` grava `avancar_etapa` na transação do usecase de financiamento
  que o chama, e conta na execução dele.

## Testes

1. **Banco** (`auditoria.constraints.test.ts`): `UPDATE` e `DELETE` falham com `DW001` pela role `postgres`.
2. **`Handler`** (`Handler.auditoria.test.ts`): autor certo nos casos da tabela; erro depois do
   `auditar` desfaz ação e evento; usecase aninhado grava na mesma transação e cai junto;
   `auditar` em leitura é recusado; formato de `dados` conferido em runtime; o alarme dispara.
3. **Por usecase:** o teste de cada módulo afirma o evento gravado.
4. **Guarda** (`shared/auditoria/cobertura.test.ts`): todo usecase `'registra'` tem formato no
   mapa, nenhum formato é órfão, nenhum tem campo `senha`/`token`/`cpf`, todo `name` é snake_case.
   Verificada por mutação: remover uma entrada do mapa a faz falhar nomeando a ação.

## Em aberto

- **`em` igual para eventos da mesma transação.** `now()` é o início da transação; `abrir_processo_caixa`
  e o `avancar_etapa` que ele dispara saem com o mesmo instante, e a ordem entre eles fica
  indefinida. `clock_timestamp()` resolveria; decisão pendente.
- **Contagem compartilhada no caminho do financiamento.** O evento de `peloFinanciamento` conta na
  execução de quem chama; se um usecase de financiamento esquecesse o próprio `auditar`, o alarme
  não dispararia. Hoje os dois que o chamam auditam, e o teste do financiamento confere os dois.

## Fora desta task

A tela A12 e o repositório de leitura; as notificações (parte 2) e as rotinas (parte 3).

O módulo `visita` entrou na `main` durante esta task e foi auditado no mesmo PR: a guarda de
cobertura não deixaria o merge compilar sem isso.
