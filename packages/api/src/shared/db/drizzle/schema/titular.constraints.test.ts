import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { eventoPedidoTitular, pedidoTitular } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, semearCliente, semearCorretores, TABELAS, truncar } from '@test/support'
import { eq } from 'drizzle-orm'

/** O ERRCODE que o trigger `bloquear_alteracao_append_only` levanta (migration 0010). */
const APPEND_ONLY = 'DW001'
/** `check_violation`. */
const CHECK = '23514'

/** O Drizzle embrulha o erro do driver; o `code` fica na corrente de `cause`. */
function codigoPostgres(erro: unknown): unknown {
	for (let atual: unknown = erro; typeof atual === 'object' && atual !== null; ) {
		const { code, cause } = atual as { code?: unknown; cause?: unknown }
		if (typeof code === 'string') return code
		if (cause === atual) break
		atual = cause
	}
	return undefined
}

let clienteId: string

const recebido = (): typeof pedidoTitular.$inferInsert => ({
	id: randomUUID(),
	clienteId,
	tipo: 'CORRECAO',
	estado: 'RECEBIDO',
	canal: 'WHATSAPP',
	descricao: 'quer corrigir o e-mail',
	recebidoEm: new Date('2026-09-10T12:00:00Z'),
	venceEm: new Date('2026-09-25T12:00:00Z'),
	registradoPor: CORRETOR_ID,
})

const falhaNoCheck = async (linha: typeof pedidoTitular.$inferInsert) => {
	const { error } = await tryCatchAsync(() => db.insert(pedidoTitular).values(linha))
	expect(codigoPostgres(error)).toBe(CHECK)
}

/** Os CHECKs repetem a entidade no banco: pedido do titular é prova de cumprimento da LGPD. */
describe('pedido_titular · constraints', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearCorretores()
		clienteId = await semearCliente()
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	it('aceita um pedido recebido', async () => {
		await db.insert(pedidoTitular).values(recebido())
		expect(await db.select().from(pedidoTitular)).toHaveLength(1)
	})

	it('recusa a pausa sem pausado_em', async () => {
		await falhaNoCheck({ ...recebido(), estado: 'AGUARDANDO_TITULAR', estadoAntesDaPausa: 'RECEBIDO' })
	})

	it('recusa pausado_em fora da pausa', async () => {
		await falhaNoCheck({ ...recebido(), pausadoEm: new Date(), estadoAntesDaPausa: 'RECEBIDO' })
	})

	it('recusa pausa que guarda um estado que não pode ser pausado', async () => {
		await falhaNoCheck({
			...recebido(),
			estado: 'AGUARDANDO_TITULAR',
			pausadoEm: new Date(),
			estadoAntesDaPausa: 'RESPONDIDO',
		})
	})

	it('recusa a recusa sem motivo', async () => {
		await falhaNoCheck({
			...recebido(),
			estado: 'RECUSADO',
			meioConfirmacao: 'CONTATO_CADASTRADO',
			encerradoEm: new Date(),
			respostaEmail: 'PENDENTE',
		})
	})

	it('recusa pedido respondido sem encerrado_em', async () => {
		await falhaNoCheck({
			...recebido(),
			estado: 'RESPONDIDO',
			meioConfirmacao: 'CONTATO_CADASTRADO',
			respostaEmail: 'ENVIADO',
		})
	})

	it('recusa SEM_EMAIL sem o canal da entrega', async () => {
		await falhaNoCheck({
			...recebido(),
			estado: 'RESPONDIDO',
			meioConfirmacao: 'CONTATO_CADASTRADO',
			encerradoEm: new Date(),
			respostaEmail: 'SEM_EMAIL',
		})
	})

	it('recusa pedido em análise sem meio de confirmação', async () => {
		await falhaNoCheck({ ...recebido(), estado: 'EM_ANALISE' })
	})

	it('aceita a recusa por identidade não confirmada sem meio de confirmação', async () => {
		await db.insert(pedidoTitular).values({
			...recebido(),
			estado: 'RECUSADO',
			motivoRecusa: 'IDENTIDADE_NAO_CONFIRMADA',
			encerradoEm: new Date(),
			respostaEmail: 'PENDENTE',
		})
		expect(await db.select().from(pedidoTitular)).toHaveLength(1)
	})

	const copia = {
		copiaChavePdf: 'copia/p/g.pdf',
		copiaChaveZip: 'copia/p/g.zip',
		copiaGeradaEm: new Date('2026-09-20T12:00:00Z'),
		copiaExpiraEm: new Date('2026-09-27T12:00:00Z'),
	}

	it('aceita a cópia inteira num pedido de cópia', async () => {
		await db.insert(pedidoTitular).values({ ...recebido(), tipo: 'COPIA', ...copia })
		expect(await db.select().from(pedidoTitular)).toHaveLength(1)
	})

	it('recusa a cópia pela metade', async () => {
		await falhaNoCheck({ ...recebido(), tipo: 'COPIA', ...copia, copiaExpiraEm: null })
	})

	it('recusa cópia em pedido de outro tipo', async () => {
		await falhaNoCheck({ ...recebido(), tipo: 'CORRECAO', ...copia })
	})
})

describe('evento_pedido_titular · autor', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearCorretores()
		clienteId = await semearCliente()
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	it('só a expiração da cópia, que é da rotina, fica sem autor', async () => {
		const pedido = { ...recebido(), tipo: 'COPIA' as const }
		await db.insert(pedidoTitular).values(pedido)
		const evento = (tipo: 'COPIA_EXPIRADA' | 'COMENTARIO') => ({
			id: randomUUID(),
			pedidoId: pedido.id as string,
			tipo,
			autorId: null,
		})

		await db.insert(eventoPedidoTitular).values(evento('COPIA_EXPIRADA'))
		const { error } = await tryCatchAsync(() => db.insert(eventoPedidoTitular).values(evento('COMENTARIO')))
		expect(codigoPostgres(error)).toBe(CHECK)
	})
})

describe('evento_pedido_titular · append-only', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearCorretores()
		clienteId = await semearCliente()
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	const gravarEvento = async () => {
		const pedido = recebido()
		await db.insert(pedidoTitular).values(pedido)
		const id = randomUUID()
		await db.insert(eventoPedidoTitular).values({
			id,
			pedidoId: pedido.id as string,
			tipo: 'COMENTARIO',
			autorId: CORRETOR_ID,
			texto: 'ligar amanhã',
		})
		return id
	}

	it('recusa UPDATE, inclusive para a role dona da tabela', async () => {
		const id = await gravarEvento()
		const { error } = await tryCatchAsync(() =>
			db.update(eventoPedidoTitular).set({ texto: 'outro' }).where(eq(eventoPedidoTitular.id, id)),
		)
		expect(codigoPostgres(error)).toBe(APPEND_ONLY)
	})

	it('recusa DELETE', async () => {
		const id = await gravarEvento()
		const { error } = await tryCatchAsync(() =>
			db.delete(eventoPedidoTitular).where(eq(eventoPedidoTitular.id, id)),
		)
		expect(codigoPostgres(error)).toBe(APPEND_ONLY)
	})
})
