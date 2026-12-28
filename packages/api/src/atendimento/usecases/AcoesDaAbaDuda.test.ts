import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Conversa } from '@atendimento/entities'
import { Canal, EstadoConversa } from '@atendimento/enums'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import { ChaveDaDuda, ConversaRepository } from '@atendimento/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { chaveDaDuda } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { MudarChaveDaDuda } from './MudarChaveDaDuda'
import { ResolverChamado } from './ResolverChamado'

const como = (papel: Papel, id: string) => ({ usuario: { id, email: 'x@dw.com', papel } })
const gerente = como(Papel.GERENTE, ADMIN_ID)
const outros = [como(Papel.CORRETOR, CORRETOR_ID), como(Papel.CORRESPONDENTE, CORRESPONDENTE_ID)]
const T = new Date('2026-12-03T12:00:00Z')

/** O que a gerente faz na aba Duda (task 130.5). */
describe('ações da aba Duda', () => {
	let bed: TestBed
	let conversas: ConversaRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		conversas = bed.resolve(ConversaRepository)
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		process.env.ATENDIMENTO_LIGADO = 'true'
	})
	afterEach(() => {
		delete process.env.ATENDIMENTO_LIGADO
	})
	afterAll(() => bed.destroy())

	describe('a chave', () => {
		const mudar = (ligada: boolean, ctx: object = gerente) =>
			bed.resolve<MudarChaveDaDuda>(MudarChaveDaDuda).execute({ ligada }, ctx)

		it('desliga e religa numa linha só, e a auditoria diz quem', async () => {
			expect(await mudar(false)).toEqual({ ligada: false })
			expect(await mudar(true)).toEqual({ ligada: true })
			const linhas = await db.select().from(chaveDaDuda)
			expect(linhas).toHaveLength(1)
			expect(linhas[0]).toMatchObject({ ligada: true, atualizadaPor: ADMIN_ID })
			const eventos = await eventosDe('mudar_chave_da_duda')
			expect(eventos.map(e => [e.dados, e.autorId])).toEqual([
				[{ ligada: false }, ADMIN_ID],
				[{ ligada: true }, ADMIN_ID],
			])
		})

		it('guarda desde quando está ligada; ligar de novo o que já estava ligado não mexe na hora', async () => {
			const chave = bed.resolve<ChaveDaDuda>(ChaveDaDuda)
			expect(await chave.ligadaDesde()).toBeNull()
			await mudar(false)
			expect(await chave.ligadaDesde()).toBeNull()
			await mudar(true)
			const desde = await chave.ligadaDesde()
			expect(desde).toBeInstanceOf(Date)
			await mudar(true)
			expect(await chave.ligadaDesde()).toEqual(desde)
		})

		it('com a variável do servidor desligada, recusa e não grava', async () => {
			delete process.env.ATENDIMENTO_LIGADO
			expect((await erroDe(mudar(true))).code).toBe('ATENDIMENTO_DESLIGADO')
			expect(await db.select().from(chaveDaDuda)).toEqual([])
		})

		it('só a gerente mexe', async () => {
			for (const ctx of outros) expect((await erroDe(mudar(false, ctx))).code).toBe('NAO_AUTORIZADO')
			expect(await db.select().from(chaveDaDuda)).toEqual([])
		})
	})

	describe('"Já resolvi"', () => {
		const chamada = async () => {
			const conversa = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1784' })
			conversa.chamouPessoa(T, { motivo: 'Perguntou de um imóvel usado' })
			await conversas.save(conversa)
			return conversa.id.value
		}
		const resolver = (conversaId: string, ctx: object = gerente) =>
			bed.resolve<ResolverChamado>(ResolverChamado).execute({ conversaId }, ctx)

		it('tira da espera e deixa a Duda calada; de novo, não faz nada', async () => {
			const id = await chamada()
			expect(await resolver(id)).toEqual({ resolvido: true })
			const lida = await conversas.findById(id)
			expect([lida?.chamadoEm, lida?.estado]).toEqual([null, EstadoConversa.COM_PESSOA])
			expect(await resolver(id)).toEqual({ resolvido: false })
		})

		it('duas gerentes ao mesmo tempo: uma resolve, nenhuma falha', async () => {
			const id = await chamada()
			const saidas = await Promise.all([resolver(id), resolver(id)])
			expect(saidas.map(s => s.resolvido).sort()).toEqual([false, true])
		})

		it('conversa que não existe é recusada, e só a gerente resolve', async () => {
			expect((await erroDe(resolver(crypto.randomUUID()))).code).toBe('CONVERSA_NAO_ENCONTRADA')
			const id = await chamada()
			for (const ctx of outros) expect((await erroDe(resolver(id, ctx))).code).toBe('NAO_AUTORIZADO')
			expect((await conversas.findById(id))?.chamadoEm).toEqual(T)
		})
	})
})
