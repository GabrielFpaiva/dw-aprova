import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { mudancasDeLimparTudo } from '@/lib/hub/barraDeFiltros'
import type { FiltrosDosLeads } from '@/lib/hub/leadsDoGerente'
import { clicar, esperar, montarSemDom, porSlot, propsDoTipo } from '@/lib/testes/semDom'
import { BarraDeFiltros } from '../../BarraDeFiltros'
import { dimensoesDaFila, LeadsParaRecuperar } from '../Leads'
import { Padrao } from '../Leads.stories'
import { criarBuscaDaFila, mudancaDaBarra, trocaDaBarraDaFila } from './LeadsConectada'

type PropsDaA02 = ComponentProps<typeof LeadsParaRecuperar>

/**
 * A barra da A02 como a tela a monta: o `LeadsParaRecuperar` roda com as props da tela conectada, e o `BarraDeFiltros`
 * que ele devolve roda com as props que ele deu.
 */
function barraDaA02(props: Partial<PropsDaA02>) {
	const tela = montarSemDom(LeadsParaRecuperar, { ...(Padrao.args as PropsDaA02), ...props })
	const barra = propsDoTipo(tela.arvore, BarraDeFiltros)
	if (!barra) throw new Error('a A02 não montou a BarraDeFiltros')
	return montarSemDom(BarraDeFiltros, barra)
}

describe('gerente/conectadas/LeadsConectada · a busca da barra (125-A, C-8)', () => {
	/**
	 * A busca espera 300 ms para chegar à URL. Quem digita e clica "Limpar tudo" antes disso deixava o timer da busca
	 * velha de pé: o campo zerava, e a URL ganhava o texto que a pessoa acabou de apagar.
	 */
	it('digitar e limpar em menos de 300 ms não traz a busca velha', async () => {
		const campo: string[] = []
		const naUrl: string[] = []
		const fila = criarBuscaDaFila({
			escrever: texto => campo.push(texto),
			aplicar: busca => naUrl.push(busca),
		})
		const barra = barraDaA02({ busca: 'ana', aoBuscar: fila.buscar })

		fila.buscar('ana')
		clicar(porSlot(barra.arvore, 'limpar-tudo')[0])
		await esperar(450)

		expect(campo.at(-1)).toBe('')
		expect(naUrl.filter(busca => busca !== '')).toEqual([])
		barra.desmontar()
	})

	it('digitar de novo depois do atraso leva só o último texto à URL, e há texto esperando enquanto o timer vive', async () => {
		const naUrl: string[] = []
		const fila = criarBuscaDaFila({ escrever: () => {}, aplicar: busca => naUrl.push(busca), ms: 30 })
		expect(fila.digitando()).toBe(false)
		fila.buscar('an')
		fila.buscar('ana')
		expect(fila.digitando()).toBe(true)
		await esperar(80)
		expect(naUrl).toEqual(['ana'])
		expect(fila.digitando()).toBe(false)
	})

	/**
	 * A barra chama `buscar('')` e a `trocar` com a busca em `null`. Se o `buscar('')` deixasse o timer vivo, um
	 * `trocar({ busca: '' })` chegaria 300 ms depois e sobrescreveria o filtro que a pessoa escolheu nesse intervalo.
	 */
	it('o Limpar tudo não agenda outra troca', async () => {
		const trocas: Partial<FiltrosDosLeads>[] = []
		const campo: string[] = []
		const trocar = (mudanca: Partial<FiltrosDosLeads>) => trocas.push(mudanca)
		const fila = criarBuscaDaFila({
			escrever: texto => campo.push(texto),
			aplicar: busca => trocar({ busca }),
		})
		const barra = barraDaA02({
			busca: 'ana',
			aoBuscar: fila.buscar,
			aoTrocarFiltros: trocaDaBarraDaFila(fila, trocar),
		})

		fila.buscar('ana')
		clicar(porSlot(barra.arvore, 'limpar-tudo')[0])
		await esperar(450)

		// uma só troca, a das dimensões e da busca juntas; nada chega 300 ms depois
		expect(trocas).toEqual([{ triagem: null, atribuicao: null, origem: null, credito: null, busca: '' }])
		expect(fila.digitando()).toBe(false)
		expect(campo.at(-1)).toBe('')
		barra.desmontar()
	})

	it('cancelar (a tela saiu) não deixa a busca chegar à URL', async () => {
		const naUrl: string[] = []
		const fila = criarBuscaDaFila({ escrever: () => {}, aplicar: busca => naUrl.push(busca), ms: 30 })
		fila.buscar('ana')
		fila.cancelar()
		expect(fila.digitando()).toBe(false)
		await esperar(80)
		expect(naUrl).toEqual([])
	})
})

describe('gerente/conectadas/LeadsConectada · as trocas da barra (D-16)', () => {
	/** `lerFiltrosDosLeads` devolve `corretor: null` sempre: o `?corretor=` de um link antigo não entra na chamada. */
	it('só as chaves das dimensões e a busca passam: o corretor e a aba não', () => {
		expect(
			mudancaDaBarra({
				corretor: 'c1',
				estado: 'NOVO',
				triagem: 'NAO_TRIADO',
				atribuicao: '',
				origem: 'INSTAGRAM',
				credito: null,
				busca: 'ana',
			}),
		).toEqual({ triagem: 'NAO_TRIADO', atribuicao: null, origem: 'INSTAGRAM', credito: null, busca: 'ana' })
	})

	it('o "Limpar tudo" tira as quatro dimensões e zera a busca, sem tocar o corretor nem a aba', () => {
		const filtros = Padrao.args?.filtros
		expect(filtros).toBeDefined()
		const limpar = mudancaDaBarra(mudancasDeLimparTudo(dimensoesDaFila(filtros)))
		expect(limpar).toEqual({ triagem: null, atribuicao: null, origem: null, credito: null, busca: '' })
		expect('corretor' in limpar).toBe(false)
	})

	it('a barra chama a troca com o que a tela entende', () => {
		const trocas: unknown[] = []
		const barra = barraDaA02({ aoTrocarFiltros: m => trocas.push(mudancaDaBarra(m)), busca: 'ana' })
		clicar(porSlot(barra.arvore, 'limpar-tudo')[0])
		expect(trocas).toEqual([{ triagem: null, atribuicao: null, origem: null, credito: null, busca: '' }])
		barra.desmontar()
	})
})
