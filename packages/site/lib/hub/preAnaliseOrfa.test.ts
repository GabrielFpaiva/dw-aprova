import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	atribuirPreAnalise,
	caminhoDaAtribuicao,
	correspondenteEscolhido,
	mensagemDeAtribuirPreAnalise,
} from './preAnaliseOrfa'

const lista = [
	{ id: 'a', nome: 'Fernanda Melo', disponivel: true },
	{ id: 'b', nome: 'Rodrigo Caldas', disponivel: false },
]

/** Task 106.5, E-3b: o "Atribuir" da pré-análise órfã na B16 do Gerente. */
describe('hub · atribuir a pré-análise órfã', () => {
	it('o caminho é o PUT da API', () => {
		expect(caminhoDaAtribuicao('p1')).toBe('/pre-analises/p1/correspondente')
	})

	describe('correspondenteEscolhido', () => {
		it('sem escolha, o primeiro da lista (o pen marca o primeiro)', () => {
			expect(correspondenteEscolhido(lista, null)).toBe('a')
		})

		it('a escolha que segue na lista fica, inclusive o indisponível', () => {
			expect(correspondenteEscolhido(lista, 'b')).toBe('b')
		})

		it('a escolha que saiu da lista relida volta ao primeiro', () => {
			expect(correspondenteEscolhido(lista, 'sumiu')).toBe('a')
		})

		it('a lista vazia não tem escolha', () => {
			expect(correspondenteEscolhido([], 'a')).toBeNull()
			expect(correspondenteEscolhido([], null)).toBeNull()
		})
	})

	describe('o desfecho', () => {
		const tela = (relida: boolean | Error = true) => {
			const chamadas: { caminho: string; corpo: unknown }[] = []
			let releituras = 0
			return {
				chamadas,
				releituras: () => releituras,
				reler: async () => {
					releituras += 1
					if (relida instanceof Error) throw relida
					return relida
				},
				chamar: (falha?: unknown) => async (caminho: string, corpo: unknown) => {
					chamadas.push({ caminho, corpo })
					if (falha) throw falha
				},
			}
		}

		it('atribuída: manda o PUT com o escolhido e relê antes de fechar', async () => {
			const t = tela()
			const desfecho = await atribuirPreAnalise('p1', 'a', { chamar: t.chamar(), reler: t.reler })
			expect(desfecho).toEqual({ tipo: 'ATRIBUIDA' })
			expect(t.chamadas).toEqual([
				{ caminho: '/pre-analises/p1/correspondente', corpo: { correspondenteId: 'a' } },
			])
			expect(t.releituras()).toBe(1)
		})

		it('atribuída com a releitura caída: segue atribuída, não vira "tente de novo"', async () => {
			const t = tela(new Error('rede'))
			expect(await atribuirPreAnalise('p1', 'a', { chamar: t.chamar(), reler: t.reler })).toEqual({
				tipo: 'ATRIBUIDA',
			})
		})

		for (const [codigo, status] of [
			['PRE_ANALISE_JA_ATRIBUIDA', 409],
			['PRE_ANALISE_ENCERRADA', 409],
			['CORRESPONDENTE_INVALIDO', 409],
			['PRE_ANALISE_NAO_ENCONTRADA', 404],
		] as const) {
			it(`a recusa terminal ${codigo} relê, fecha e diz se a tela foi atualizada`, async () => {
				const erro = new ErroDaApi(status, codigo)
				const t = tela()
				const desfecho = await atribuirPreAnalise('p1', 'a', { chamar: t.chamar(erro), reler: t.reler })
				expect(desfecho).toEqual({ tipo: 'FECHA', texto: mensagemDeAtribuirPreAnalise(erro, true) })
				expect(t.releituras()).toBe(1)

				const semReleitura = tela(false)
				expect(
					await atribuirPreAnalise('p1', 'a', {
						chamar: semReleitura.chamar(erro),
						reler: semReleitura.reler,
					}),
				).toEqual({ tipo: 'FECHA', texto: mensagemDeAtribuirPreAnalise(erro, false) })
			})
		}

		it('a falha depois do commit relê e fecha, sem convidar a repetir', async () => {
			const erro = new ErroDaApi(500, 'SAIDA_INVALIDA')
			const t = tela()
			const desfecho = await atribuirPreAnalise('p1', 'a', { chamar: t.chamar(erro), reler: t.reler })
			expect(desfecho.tipo).toBe('FECHA')
			expect(desfecho.tipo === 'FECHA' && desfecho.texto).toContain('pode já ter sido concluído')
			expect(t.releituras()).toBe(1)
		})

		it('a falha de rede fica no diálogo: lança, sem reler', async () => {
			const erro = new ErroDaApi(503, null)
			const t = tela()
			let lancado: unknown
			try {
				await atribuirPreAnalise('p1', 'a', { chamar: t.chamar(erro), reler: t.reler })
			} catch (e) {
				lancado = e
			}
			expect(lancado).toBe(erro)
			expect(t.releituras()).toBe(0)
		})
	})

	describe('mensagemDeAtribuirPreAnalise', () => {
		it('cada recusa diz o que houve e se a tela foi atualizada', () => {
			expect(mensagemDeAtribuirPreAnalise(new ErroDaApi(409, 'PRE_ANALISE_JA_ATRIBUIDA'))).toBe(
				'Esta pré-análise já tem correspondente. A tela foi atualizada.',
			)
			expect(mensagemDeAtribuirPreAnalise(new ErroDaApi(409, 'PRE_ANALISE_ENCERRADA'))).toBe(
				'Esta pré-análise foi encerrada. A tela foi atualizada.',
			)
			expect(mensagemDeAtribuirPreAnalise(new ErroDaApi(409, 'CORRESPONDENTE_INVALIDO'))).toBe(
				'O correspondente escolhido não está mais ativo. Escolha outro. A tela foi atualizada.',
			)
			expect(mensagemDeAtribuirPreAnalise(new ErroDaApi(404, 'PRE_ANALISE_NAO_ENCONTRADA'), false)).toBe(
				'Esta pré-análise não existe mais. Não foi possível atualizar a tela. Atualize a página.',
			)
		})

		it('o resto manda tentar de novo', () => {
			expect(mensagemDeAtribuirPreAnalise(new ErroDaApi(503, null))).toBe(
				'Não foi possível atribuir a pré-análise. Tente de novo.',
			)
		})
	})
})
