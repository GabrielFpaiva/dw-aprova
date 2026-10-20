import { sql } from 'drizzle-orm'
import {
	check,
	index,
	integer,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { negociacao } from './negociacao'
import { usuario } from './usuario'

export const tipoDocumento = pgEnum('tipo_documento', [
	'RG_CPF',
	'COMPROVANTE_RENDA',
	'COMPROVANTE_RESIDENCIA',
	'CERTIDAO_ESTADO_CIVIL',
	'CERTIDAO_NASCIMENTO',
	'EXTRATO_BANCARIO',
	'CONTRACHEQUE',
	'CARTEIRA_TRABALHO',
	'IMPOSTO_RENDA',
	'FGTS',
	'PERSONALIZADO',
])

export const origemDocumento = pgEnum('origem_documento', ['APP', 'WHATSAPP'])

export const situacaoDocumento = pgEnum('situacao_documento', [
	'ENVIANDO',
	'AGUARDANDO_REVISAO',
	'APROVADO',
	'DEVOLVIDO',
	'ABANDONADO',
])

/**
 * As situações que não ocupam a vaga do índice único de tipo — a negação de
 * `SITUACOES_VIVAS` do domínio (`documento/enums/SituacaoDocumento.ts`).
 *
 * Mora aqui, e não só no domínio, pelo mesmo motivo de `ETAPAS_ENCERRADAS` em
 * `negociacao.ts`: o predicado do índice parcial abaixo é montado a partir desta lista, não
 * de um literal `'DEVOLVIDO'` escrito duas vezes. `SituacaoDocumento.test.ts` prova que as
 * duas listas não divergiram.
 */
export const SITUACOES_NAO_VIVAS = [
	'DEVOLVIDO',
	'ABANDONADO',
] as const satisfies readonly (typeof situacaoDocumento.enumValues)[number][]

/**
 * O complemento de `SITUACOES_NAO_VIVAS`: o que ocupa a vaga do índice único de tipo.
 *
 * O predicado abaixo é montado **desta** lista, na forma positiva, e não da negação — a razão é
 * operacional. `ALTER TYPE ... ADD VALUE` e o uso do rótulo novo não cabem na mesma transação
 * (`check_safe_enum_use`), e o drizzle roda todas as migrations pendentes numa transação só. Um
 * predicado escrito como `not in (…não-vivas…)` passaria a citar o rótulo recém-criado; escrito
 * como `in (…vivas…)`, cita só rótulos que já existiam. Assim, acrescentar uma situação não-viva
 * é uma migration comum. `::text` não serve de saída: predicado de índice exige função imutável,
 * e a saída de enum é stable.
 */
export const SITUACOES_VIVAS_NO_INDICE = [
	'ENVIANDO',
	'AGUARDANDO_REVISAO',
	'APROVADO',
] as const satisfies readonly (typeof situacaoDocumento.enumValues)[number][]

/** O mesmo texto que o índice parcial carrega no snapshot da migration. */
const SITUACOES_VIVAS_SQL = SITUACOES_VIVAS_NO_INDICE.map(situacao => `'${situacao}'`).join(', ')

/** Os limites do nome e da descrição do documento personalizado, os mesmos da entidade e do `CHECK`. */
export const MAXIMO_DO_NOME_PERSONALIZADO = 120
export const MAXIMO_DA_DESCRICAO_PERSONALIZADA = 500

export const acaoDocumento = pgEnum('acao_documento', ['ABERTURA', 'DOWNLOAD'])

export const finalidadeDownload = pgEnum('finalidade_download', ['ENVIAR_CAIXA', 'ANEXAR_EXIGENCIA', 'OUTRO'])

/**
 * O documento personalizado (task 89, reunião de 08/10): a vaga fora da lista padrão que o corretor, o
 * correspondente ou o Gerente abre numa negociação, com nome e descrição. Aberta sem arquivo, é um
 * **pedido**: fica pendente até alguém anexar. Aberta com arquivo, o anexo nasce junto. O arquivo é um
 * `documento` comum, de tipo `PERSONALIZADO`, que aponta para cá (`documento.personalizado_id`) e segue a
 * mesma revisão, a mesma correção e o mesmo download dos outros.
 *
 * Imutável: sem edição de nome nem de descrição. Por isso o `documento` copia os dois
 * (`nome_personalizado`, `descricao_personalizada`), e toda leitura de documento escreve o nome sem
 * juntar esta tabela. Não conta em leva nenhuma: o envio ao banco não espera por ele.
 */
export const documentoPersonalizado = pgTable(
	'documento_personalizado',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		negociacaoId: uuid('negociacao_id')
			.notNull()
			.references(() => negociacao.id),
		nome: text('nome').notNull(),
		descricao: text('descricao').notNull(),
		criadoPor: uuid('criado_por')
			.notNull()
			.references(() => usuario.id),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		index('documento_personalizado_negociacao_idx').on(table.negociacaoId),
		index('documento_personalizado_cliente_idx').on(table.clienteId),
		check(
			'documento_personalizado_nome_preenchido',
			sql`length(btrim(${table.nome})) between 1 and ${sql.raw(String(MAXIMO_DO_NOME_PERSONALIZADO))}`,
		),
		check(
			'documento_personalizado_descricao_preenchida',
			sql`length(btrim(${table.descricao})) between 1 and ${sql.raw(String(MAXIMO_DA_DESCRICAO_PERSONALIZADA))}`,
		),
	],
).enableRLS()

/**
 * O arquivo do cliente, e o que aconteceu com ele.
 *
 * `cliente_id` é o dono; `negociacao_id` é **o relógio**, e é nulo no onboarding, que
 * acontece antes de existir negociação. A tela B09 lista, para um mesmo cliente, documento
 * de negociação anterior com acesso já expirado — então quem é dono é o cliente.
 *
 * `nome_arquivo` guarda o nome do usuário, com acento; a chave no storage é o id. O Supabase
 * Storage recusa chave fora do ASCII, e a nota em `shared/storage/DocumentoStorage.ts`
 * explica por que higienizar por baixo do pano seria pior.
 */
export const documento = pgTable(
	'documento',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		negociacaoId: uuid('negociacao_id').references(() => negociacao.id),
		tipo: tipoDocumento('tipo').notNull(),
		origem: origemDocumento('origem').notNull(),
		situacao: situacaoDocumento('situacao').notNull().default('ENVIANDO'),
		nomeArquivo: text('nome_arquivo').notNull(),
		contentType: text('content_type').notNull(),
		tamanhoBytes: integer('tamanho_bytes').notNull(),
		tentativa: integer('tentativa').notNull().default(1),
		/** Nulo quando veio do app: quem enviou foi o próprio cliente. */
		anexadoPor: uuid('anexado_por').references(() => usuario.id),
		revisadoPor: uuid('revisado_por').references(() => usuario.id),
		revisadoEm: timestamp('revisado_em', { withTimezone: true }),
		motivoDevolucao: text('motivo_devolucao'),
		/**
		 * Quando o corretor conferiu o documento na pré-aprovação do app (task 29, frente 4; o Gabriel, sobre a #297):
		 * conta para liberar a pré-aprovação, e o documento segue esperando a aprovação do correspondente.
		 */
		conferidoPeloCorretorEm: timestamp('conferido_pelo_corretor_em', { withTimezone: true }),
		/**
		 * A vaga personalizada que este arquivo preenche (task 89), e a cópia do nome e da descrição dela.
		 * Os três juntos, nulos nos tipos da lista padrão: ver o `CHECK` abaixo.
		 */
		personalizadoId: uuid('personalizado_id').references(() => documentoPersonalizado.id),
		nomePersonalizado: text('nome_personalizado'),
		descricaoPersonalizada: text('descricao_personalizada'),
		enviadoEm: timestamp('enviado_em', { withTimezone: true }).notNull().defaultNow(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		/**
		 * Um documento vivo por tipo, por negociação. Duplo clique no botão anexar reproduz
		 * isso no primeiro dia de uso.
		 *
		 * **`negociacao_id is not null` não é detalhe.** O onboarding pede mais de um documento
		 * do mesmo tipo — dois contracheques para a renda formal, o que
		 * `documentosDeRendaNaEntrada` conta. Sem este recorte, o segundo contracheque de todo
		 * cliente seria recusado. Onde não há negociação não há checklist
		 * de tipos distintos, e sim uma sequência.
		 *
		 * De quebra, o índice nunca vê nulo em `negociacao_id`, então não precisa de
		 * `nulls not distinct`.
		 *
		 * **O contracheque também fica de fora** (spec 2026-09-28-documentos-em-duas-levas): a
		 * primeira leva de renda formal pede dois na mesma negociação. O limite de dois é do
		 * `IniciarAnexo`, que trava a negociação antes de contar.
		 */
		uniqueIndex('documento_tipo_vivo_unico')
			.on(table.clienteId, table.tipo, table.negociacaoId)
			.where(
				sql`${table.situacao} in (${sql.raw(SITUACOES_VIVAS_SQL)}) and ${table.negociacaoId} is not null and ${table.tipo} <> 'CONTRACHEQUE' and ${table.personalizadoId} is null`,
			),
		/**
		 * O documento personalizado também sai do índice acima (`personalizado_id is null`): uma negociação
		 * tem quantos quiser. O que vale para ele é um vivo **por vaga**, aqui. O recorte é pela coluna e
		 * não pelo rótulo `'PERSONALIZADO'`, que nasce na mesma migration e não pode ser usado na mesma
		 * transação (ver `SITUACOES_VIVAS_NO_INDICE`).
		 */
		uniqueIndex('documento_personalizado_vivo_unico')
			.on(table.personalizadoId)
			.where(
				sql`${table.situacao} in (${sql.raw(SITUACOES_VIVAS_SQL)}) and ${table.personalizadoId} is not null`,
			),
		/** A vaga e a cópia do nome e da descrição andam juntas: as três nulas ou as três preenchidas. */
		check(
			'documento_personalizado_completo',
			sql`(${table.personalizadoId} is null) = (${table.nomePersonalizado} is null) and (${table.personalizadoId} is null) = (${table.descricaoPersonalizada} is null)`,
		),
		index('documento_cliente_idx').on(table.clienteId),
		index('documento_negociacao_idx').on(table.negociacaoId),
		/** A fila da tela 46 filtra por situação. */
		index('documento_situacao_idx').on(table.situacao),
	],
).enableRLS()

/**
 * A liberação de acesso concedida pelo administrador, e **só ela**.
 *
 * O prazo comum não mora aqui: é `negociacao.acesso_corretor_ate`, gravado no encerramento com o
 * prazo da G05 daquele instante e lido em `documento/objects/AcessoAoDocumento.ts`. O que esta
 * tabela guarda é a exceção — alguém devolveu o acesso depois do prazo, por um motivo escrito, e a
 * concessão dura o prazo da G05 vigente quando foi dada.
 *
 * Append-only, como a `redistribuicao`: sem `UPDATE` e sem `DELETE`. Revogar seria editar
 * linha de auditoria; quem não deve mais alcançar espera a concessão expirar, e o prazo é
 * escolhido por quem concede.
 *
 * Quem barra a escrita é o trigger `acesso_documento_append_only` da migration — inclusive
 * para `postgres`, o dono da tabela e a role que a própria API usa em todo ambiente. Um
 * `REVOKE` sozinho não alcançaria o dono; ver o comentário do `REVOKE` na migration 0010.
 *
 * A concessão é **por negociação**, não por documento: liberar arquivo por arquivo faria o
 * administrador despachar nove pedidos do mesmo cliente para responder a uma pergunta só.
 */
export const acessoDocumento = pgTable(
	'acesso_documento',
	{
		id: uuid('id').primaryKey(),
		negociacaoId: uuid('negociacao_id')
			.notNull()
			.references(() => negociacao.id),
		concedidoA: uuid('concedido_a')
			.notNull()
			.references(() => usuario.id),
		concedidoPor: uuid('concedido_por')
			.notNull()
			.references(() => usuario.id),
		motivo: text('motivo').notNull(),
		expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('acesso_documento_busca_idx').on(table.negociacaoId, table.concedidoA)],
).enableRLS()

/**
 * Toda abertura e todo download.
 *
 * Uma tabela com `acao`, e não duas tabelas: as telas B09 e C03 dizem "toda abertura **e**
 * todo download vão para a auditoria" — dois eventos sobre o mesmo objeto.
 *
 * `finalidade` e `descricao` são nulos em `ABERTURA`. Em `DOWNLOAD` a finalidade é
 * obrigatória, e a descrição é obrigatória quando a finalidade é `OUTRO` — as três opções
 * da tela C07. A regra é imposta pelo `CHECK` abaixo, além da entidade: é dado de auditoria,
 * e auditoria não depende de o código estar certo.
 *
 * Append-only de verdade — mas não por causa do `REVOKE UPDATE, DELETE` da migration: essa
 * role (`postgres`) é dona das duas tabelas de auditoria, e dono ignora `GRANT`/`REVOKE`.
 * Quem de fato barra `UPDATE` e `DELETE`, dono incluído, é o trigger
 * `evento_documento_append_only`, também na migration — o `REVOKE` fica como defesa em
 * profundidade contra a Data API (PostgREST/Studio) e como documentação de intenção, não
 * como o mecanismo. Continua depois de `EventoAuditoria` existir, porque a B09 e a C03 leem
 * daqui: abrir e baixar também gravam em `evento_auditoria`, na mesma transação — decisão de
 * 18/09/2026, spec `2026-09-18-auditoria-design.md`.
 */
export const eventoDocumento = pgTable(
	'evento_documento',
	{
		id: uuid('id').primaryKey(),
		documentoId: uuid('documento_id')
			.notNull()
			.references(() => documento.id),
		usuarioId: uuid('usuario_id')
			.notNull()
			.references(() => usuario.id),
		acao: acaoDocumento('acao').notNull(),
		finalidade: finalidadeDownload('finalidade'),
		descricao: text('descricao'),
		em: timestamp('em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		index('evento_documento_documento_idx').on(table.documentoId, table.em),
		check(
			'evento_documento_finalidade_consistente',
			sql`(${table.acao} = 'ABERTURA' and ${table.finalidade} is null and ${table.descricao} is null) or (${table.acao} = 'DOWNLOAD' and ${table.finalidade} is not null and (${table.finalidade} <> 'OUTRO' or ${table.descricao} is not null))`,
		),
	],
).enableRLS()
