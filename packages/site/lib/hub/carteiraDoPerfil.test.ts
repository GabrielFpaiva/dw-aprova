import { describe, expect, it } from 'bun:test'
import { carteiraDoPerfil } from './carteiraDoPerfil'

const carregando = { estado: 'carregando' } as const
const falhou = { estado: 'erro', erro: new Error('fora') } as const
const pronta = <T>(dados: T) => ({ estado: 'pronta', dados }) as const

/** Task 124: "Minha carteira" no Meu perfil, pelas leituras que o Hub já tem (sem endpoint novo). */
describe('hub · Meu perfil, a carteira do papel', () => {
	it('o corretor vê os leads em aberto (sem os "Sem possibilidade") e os clientes da carteira', () => {
		const carteira = carteiraDoPerfil('CORRETOR', {
			leads: pronta({ contagem: { TODOS: 9, NOVO: 3, SEM_POSSIBILIDADE: 2 } }),
			clientes: pronta({ pagina: { atual: 1, porPagina: 10, total: 37 } }),
		})

		expect(carteira).toEqual([
			{ rotulo: 'Leads em aberto', valor: '7' },
			{ rotulo: 'Clientes na carteira', valor: '37' },
		])
	})

	it('a gerente vê o tamanho da equipe', () => {
		expect(
			carteiraDoPerfil('GERENTE', {
				equipe: pronta({ indicadores: { corretoresAtivos: 8, correspondentesAtivos: 3 } }),
			}),
		).toEqual([
			{ rotulo: 'Corretores ativos', valor: '8' },
			{ rotulo: 'Correspondentes ativos', valor: '3' },
		])
	})

	it('o correspondente vê os processos em andamento', () => {
		expect(carteiraDoPerfil('CORRESPONDENTE', { processos: pronta({ total: 12 }) })).toEqual([
			{ rotulo: 'Processos em andamento', valor: '12' },
		])
	})

	it('o financeiro não tem carteira', () => {
		expect(carteiraDoPerfil('FINANCEIRO', {})).toBeUndefined()
		expect(carteiraDoPerfil(undefined, {})).toBeUndefined()
	})

	it('a leitura a caminho mostra reticências; a que falhou, ou a API de antes sem o campo, um traço', () => {
		expect(
			carteiraDoPerfil('CORRETOR', { leads: carregando, clientes: pronta({}) })?.map(i => i.valor),
		).toEqual(['…', '—'])
		expect(carteiraDoPerfil('CORRESPONDENTE', { processos: falhou })?.[0]?.valor).toBe('—')
	})
})
