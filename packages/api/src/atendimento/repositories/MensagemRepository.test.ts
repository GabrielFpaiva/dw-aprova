import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Conversa, Mensagem } from '@atendimento/entities'
import { AutorMensagem, Canal } from '@atendimento/enums'
import { INSTANCE_REGISTRY } from '@atendimento/registry'
import { TABELAS, TestBed } from '@test/support'
import { ConversaRepository } from './ConversaRepository'
import { MensagemRepository } from './MensagemRepository'
import { MockMensagemRepository } from './MockMensagemRepository'

const T = new Date('2026-12-03T12:00:00Z')

const contrato = (nome: string, criar: () => Promise<{ repo: MensagemRepository; conversaId: string }>) =>
	describe(nome, () => {
		let repo: MensagemRepository
		let conversaId: string

		beforeEach(async () => {
			;({ repo, conversaId } = await criar())
		})

		const mensagem = (texto: string, idExterno: string | null = null, autor = AutorMensagem.PESSOA) =>
			Mensagem.criar({ conversaId, autor, texto, idExterno, em: T })

		it('a reentrega do mesmo mid grava uma vez', async () => {
			expect(await repo.registrar(mensagem('oi', 'mid.1'))).toBe(true)
			expect(await repo.registrar(mensagem('oi', 'mid.1'))).toBe(false)
			expect(await repo.recentes(conversaId, 10)).toHaveLength(1)
		})

		it('sem mid, grava todas', async () => {
			expect(await repo.registrar(mensagem('a', null, AutorMensagem.BOT))).toBe(true)
			expect(await repo.registrar(mensagem('b', null, AutorMensagem.BOT))).toBe(true)
			expect(await repo.recentes(conversaId, 10)).toHaveLength(2)
		})

		it('o mid longo da Meta cabe', async () => {
			expect(await repo.registrar(mensagem('oi', 'aWdfZAG1faXRlbToxOklHTWVzc2FnZA'.repeat(12)))).toBe(true)
		})

		it('limite zero não devolve nada', async () => {
			await repo.registrar(mensagem('um'))
			expect(await repo.recentes(conversaId, 0)).toEqual([])
		})

		it('as últimas, da mais antiga para a mais nova, mesmo na mesma hora', async () => {
			for (const texto of ['um', 'dois', 'três']) await repo.registrar(mensagem(texto))
			const recentes = await repo.recentes(conversaId, 2)
			expect(recentes.map(m => m.texto)).toEqual(['dois', 'três'])
			expect(recentes[0]?.em).toEqual(T)
		})
	})

describe('MensagemRepository', () => {
	let testBed: TestBed

	beforeAll(async () => {
		testBed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	contrato('Drizzle', async () => {
		await testBed.reset()
		const conversa = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1784' })
		await testBed.resolve<ConversaRepository>(ConversaRepository).save(conversa)
		return { repo: testBed.resolve<MensagemRepository>(MensagemRepository), conversaId: conversa.id.value }
	})

	contrato('Mock', async () => ({ repo: new MockMensagemRepository(), conversaId: crypto.randomUUID() }))
})
