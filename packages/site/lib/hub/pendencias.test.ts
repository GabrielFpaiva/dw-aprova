import { describe, expect, it } from 'bun:test'
import {
	type IdDaPendencia,
	PENDENCIAS,
	pendenciaPorId,
	pendenciasEmOrdem,
	rotaDaPendencia,
	urlDaTask,
} from './pendencias'

/** Um id de teste: a lista está vazia, então o tipo do id é `never`. */
const ID_DE_TESTE = 'um-id-de-teste' as IdDaPendencia

describe('hub · pendências', () => {
	it('a rota da G06 leva o id', () =>
		expect(rotaDaPendencia(ID_DE_TESTE)).toBe('/dwhub/em-construcao/um-id-de-teste'))
	it('id desconhecido não quebra: devolve nulo', () => expect(pendenciaPorId('xyz')).toBeNull())
	it('nome herdado do Object não vira pendência', () => expect(pendenciaPorId('toString')).toBeNull())
	it('a lista está vazia: nenhuma barra do Hub leva à G06 desde a task 101', () => {
		expect(Object.keys(PENDENCIAS)).toEqual([])
		expect(pendenciasEmOrdem()).toEqual([])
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
})
