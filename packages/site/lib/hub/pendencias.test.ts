import { describe, expect, it } from 'bun:test'
import { PENDENCIAS, pendenciaPorId, pendenciasEmOrdem, rotaDaPendencia, urlDaTask } from './pendencias'

describe('hub · pendências', () => {
	it('a rota da G06 leva o id', () =>
		expect(rotaDaPendencia('permissoes-do-usuario')).toBe('/dwhub/em-construcao/permissoes-do-usuario'))
	it('id desconhecido não quebra: devolve nulo', () => expect(pendenciaPorId('xyz')).toBeNull())
	it('id conhecido devolve o item com o id', () =>
		expect(pendenciaPorId('central-de-notificacoes')).toMatchObject({
			id: 'central-de-notificacoes',
			task: '86e3dbq6d',
		}))
	it('a ordem põe as sem task primeiro, e dentro de cada grupo pelo título', () => {
		const ordem = pendenciasEmOrdem()
		const primeiraComTask = ordem.findIndex(p => p.task !== null)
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
	it('são 18, e 14 sem task (convidar usuário, os visualizadores da C03 e da B09 e o cadastro do estoque saíram em 28/09; a entrega do imóvel, em 29/09)', () => {
		const lista = Object.values(PENDENCIAS)
		expect(lista).toHaveLength(18)
		expect(lista.filter(p => p.task === null)).toHaveLength(14)
	})
})
