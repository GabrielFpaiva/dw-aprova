import { describe, expect, it } from 'bun:test'
import { PENDENCIAS, pendenciaPorId, pendenciasEmOrdem, rotaDaPendencia, urlDaTask } from './pendencias'

describe('hub · pendências', () => {
	it('a rota da G06 leva o id', () =>
		expect(rotaDaPendencia('permissoes-do-usuario')).toBe('/dwhub/em-construcao/permissoes-do-usuario'))
	it('id desconhecido não quebra: devolve nulo', () => expect(pendenciaPorId('xyz')).toBeNull())
	it('id conhecido devolve o item com o id', () =>
		expect(pendenciaPorId('abas-do-cliente')).toMatchObject({
			id: 'abas-do-cliente',
			task: '86e3dbq00',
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
	it('são 6, e 5 sem task (em 09/10 saiu o histórico da unidade, com a unidade, na task 93; em 30/09 saiu o histórico de documentos da B09, task 14; também em 30/09 saíram as abas da negociação, com as contagens da B08; em 29/09 saíram a entrega do imóvel, a nova simulação pela lista e o iniciar negociação pelo estoque, que ganharam diálogo, e, escondidas até existirem, a busca global, a das listas, os filtros das listas, a central de notificações, o "Novo lead" da B01 (que voltou em 30/09 com o cadastro de lead, task 18, sem virar pendência de novo), a "Nova ação" sem definição e a aba Histórico da C02)', () => {
		const lista = Object.values(PENDENCIAS)
		expect(lista).toHaveLength(6)
		expect(lista.filter(p => p.task === null)).toHaveLength(5)
	})
})
