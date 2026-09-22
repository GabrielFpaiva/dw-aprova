import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { eventoAuditoria, notificacao, preferenciaNotificacao } from '@shared/db/drizzle/schema'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, semearEquipeCompleta, TABELAS, truncar } from '@test/support'
import { eq } from 'drizzle-orm'

async function semearEvento(): Promise<string> {
	const id = randomUUID()
	await db.insert(eventoAuditoria).values({
		id,
		acao: 'abrir_solicitacao',
		autorTipo: 'SISTEMA',
		entidade: 'solicitacao',
		entidadeId: randomUUID(),
		dados: {},
	})
	return id
}

const linha = (eventoAuditoriaId: string) => ({
	id: randomUUID(),
	destinatarioId: ADMIN_ID,
	tipo: 'SOLICITACAO_ADMINISTRATIVA' as const,
	titulo: 'Solicitação administrativa',
	descricao: 'Corretor pediu cancelamento para Cliente sem nome',
	entidade: 'solicitacao',
	entidadeId: randomUUID(),
	eventoAuditoriaId,
	email: 'PENDENTE' as const,
})

describe('notificacao · constraints', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	it('recusa a segunda notificação do mesmo evento para o mesmo destinatário', async () => {
		const evento = await semearEvento()
		await db.insert(notificacao).values(linha(evento))

		const { error } = await tryCatchAsync(() => db.insert(notificacao).values(linha(evento)))

		expect(ehViolacaoDeUnicidade(error, CONSTRAINT.NOTIFICACAO_EVENTO_DESTINATARIO_UNICO)).toBe(true)
	})

	it('nasce não lida, com a data de criação', async () => {
		const nova = linha(await semearEvento())
		await db.insert(notificacao).values(nova)

		const [gravada] = await db.select().from(notificacao).where(eq(notificacao.id, nova.id))
		expect(gravada?.lidaEm).toBeNull()
		expect(gravada?.criadaEm).toBeInstanceOf(Date)
	})

	it('a preferência nasce com todos os e-mails ligados e na hora', async () => {
		await db.insert(preferenciaNotificacao).values({ usuarioId: ADMIN_ID })

		const [preferencia] = await db
			.select()
			.from(preferenciaNotificacao)
			.where(eq(preferenciaNotificacao.usuarioId, ADMIN_ID))
		expect(preferencia?.tiposSemEmail).toEqual([])
		expect(preferencia?.frequencia).toBe('NA_HORA')
	})
})
