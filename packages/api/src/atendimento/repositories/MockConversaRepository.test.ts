import { describe, expect, it } from 'bun:test'
import { Conversa } from '@atendimento/entities'
import { Canal, EstadoConversa } from '@atendimento/enums'
import { MockConversaRepository } from './MockConversaRepository'

// Como o `MockJornadaRepository`: o mock não afirma uma persistência que o banco não daria.
describe('MockConversaRepository', () => {
	const salva = async () => {
		const repo = new MockConversaRepository()
		const conversa = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1784' })
		await repo.save(conversa)
		return { repo, conversa }
	}

	it('não enxerga mutação que não foi salva', async () => {
		const { repo, conversa } = await salva()
		conversa.semInteresse()
		expect((await repo.findById(conversa.id.value))?.estado).toBe(EstadoConversa.QUALIFICANDO)
	})

	it('não deixa quem leu mutar o que está guardado', async () => {
		const { repo, conversa } = await salva()
		;(await repo.findByContato(Canal.INSTAGRAM, '1784'))?.semInteresse()
		expect((await repo.findById(conversa.id.value))?.estado).toBe(EstadoConversa.QUALIFICANDO)
	})

	it('abre uma só por pessoa no canal', async () => {
		const { repo } = await salva()
		expect(await repo.abrirSeAusente(Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1784' }))).toBe(false)
		expect(await repo.abrirSeAusente(Conversa.abrir({ canal: Canal.WHATSAPP, contato: '1784' }))).toBe(true)
	})
})
