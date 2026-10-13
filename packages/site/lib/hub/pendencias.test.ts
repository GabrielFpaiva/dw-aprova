import { describe, expect, it } from 'bun:test'
import { PENDENCIAS, pendenciaPorId, pendenciasEmOrdem, rotaDaPendencia, urlDaTask } from './pendencias'

describe('hub · pendências', () => {
	it('a rota da G06 leva o id', () =>
		expect(rotaDaPendencia('agendar-visita-pela-navbar')).toBe(
			'/dwhub/em-construcao/agendar-visita-pela-navbar',
		))
	it('id desconhecido não quebra: devolve nulo', () => expect(pendenciaPorId('xyz')).toBeNull())
	it('id conhecido devolve o item com o id', () =>
		expect(pendenciaPorId('agendar-visita-pela-navbar')).toMatchObject({
			id: 'agendar-visita-pela-navbar',
			task: null,
		}))
	it('a ordem põe as sem task primeiro, e dentro de cada grupo pelo título', () => {
		const ordem = pendenciasEmOrdem()
		const indiceComTask = ordem.findIndex(p => p.task !== null)
		const primeiraComTask = indiceComTask < 0 ? ordem.length : indiceComTask
		expect(ordem.slice(0, primeiraComTask).every(p => p.task === null)).toBe(true)
		expect(ordem.slice(primeiraComTask).every(p => p.task !== null)).toBe(true)
		const semTask = ordem.slice(0, primeiraComTask).map(p => p.titulo)
		expect(semTask).toEqual([...semTask].sort((a, b) => a.localeCompare(b, 'pt-BR')))
	})
	it('a task vira o link do ClickUp', () =>
		expect(urlDaTask('86e3dbq6d')).toBe('https://app.clickup.com/t/86e3dbq6d'))
	it('todo item tem título, pelo menos uma tela e o que falta', () => {
		for (const p of Object.values(PENDENCIAS)) {
			expect(p.titulo.length).toBeGreaterThan(0)
			expect(p.telas.length).toBeGreaterThan(0)
			expect(p.falta.length).toBeGreaterThan(0)
		}
	})
	it('restam duas sem task, depois que o "Trocar papel" e o "Redistribuir" da D03 (tasks 25 e 26) e o detalhe do evento da A12 (task 28) saíram da lista', () => {
		const lista = Object.values(PENDENCIAS)
		expect(lista).toHaveLength(2)
		expect(lista.filter(p => p.task === null)).toHaveLength(2)
	})
})
