import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	atribuirPreAnalise,
	avisoDeAtribuida,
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
	it('o aviso da atribuição grava o nome de quem recebeu', () => {
		expect(avisoDeAtribuida('Fernanda Melo')).toBe('Pré-análise atribuída a Fernanda Melo.')
	})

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

		it('sem escolha, o primeiro disponível: o indisponível na frente não é o padrão', () => {
			const indisponivelNaFrente = [
				{ id: 'x', nome: 'Rodrigo Caldas', disponivel: false },
				{ id: 'y', nome: 'Fernanda Melo', disponivel: true },
			]
			expect(correspondenteEscolhido(indisponivelNaFrente, null)).toBe('y')
			expect(correspondenteEscolhido(indisponivelNaFrente, 'sumiu')).toBe('y')
			expect(correspondenteEscolhido(indisponivelNaFrente, 'x')).toBe('x')
		})

		it('sem nenhum disponível, o primeiro', () => {
			const nenhum = [
				{ id: 'x', nome: 'Rodrigo Caldas', disponivel: false },
				{ id: 'z', nome: 'Paula Reis', disponivel: false },
			]
			expect(correspondenteEscolhido(nenhum, null)).toBe('x')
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
			expect(desfecho).toEqual({ tipo: 'ATRIBUIDA', relida: true })
			expect(t.chamadas).toEqual([
				{ caminho: '/pre-analises/p1/correspondente', corpo: { correspondenteId: 'a' } },
			])
			expect(t.releituras()).toBe(1)
		})

		it('atribuída com a releitura caída (rejeitada ou `false`): segue atribuída e diz que a tela não veio', async () => {
			for (const relida of [new Error('rede'), false]) {
				const t = tela(relida)
				expect(await atribuirPreAnalise('p1', 'a', { chamar: t.chamar(), reler: t.reler })).toEqual({
					tipo: 'ATRIBUIDA',
					relida: false,
				})
			}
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
				expect(desfecho).toEqual({
					tipo: 'FECHA',
					texto: mensagemDeAtribuirPreAnalise(erro, true),
					relida: true,
				})
				expect(t.releituras()).toBe(1)

				const semReleitura = tela(false)
				const desfechoSem = await atribuirPreAnalise('p1', 'a', {
					chamar: semReleitura.chamar(erro),
					reler: semReleitura.reler,
				})
				expect(desfechoSem).toEqual({
					tipo: 'FECHA',
					texto: mensagemDeAtribuirPreAnalise(erro, false),
					relida: false,
				})
				expect(desfechoSem.tipo === 'FECHA' && desfechoSem.texto).toContain('Atualize a página.')
			})
		}

		describe('CORRESPONDENTE_INVALIDO: o texto depende da lista relida', () => {
			const recusa = new ErroDaApi(409, 'CORRESPONDENTE_INVALIDO')
			const textoComALista = async (correspondentes: typeof lista) => {
				const t = tela()
				const desfecho = await atribuirPreAnalise('p1', 'a', {
					chamar: t.chamar(recusa),
					reler: async () => ({ preAnaliseOrfa: { id: 'p1', correspondentes } }),
				})
				return desfecho.tipo === 'FECHA' ? desfecho.texto : ''
			}

			it('a lista relida vazia não manda escolher outra: aponta para a Equipe, como o painel', async () => {
				const texto = await textoComALista([])
				expect(texto).not.toContain('Escolha outra')
				expect(texto).toBe(
					'Essa pessoa não pode mais receber pré-análises. Não há outro correspondente ativo: ative ou convide um na Equipe. A tela foi atualizada.',
				)
			})

			it('com um ou mais na lista relida, manda escolher outra (um, dois e três)', async () => {
				for (const quantos of [1, 2, 3]) {
					expect(await textoComALista(lista.concat(lista).concat(lista).slice(0, quantos))).toBe(
						'Essa pessoa não pode mais receber pré-análises. Escolha outra. A tela foi atualizada.',
					)
				}
			})

			it('a releitura que não veio não tem o que escolher: só manda atualizar a página', async () => {
				const t = tela(false)
				const desfecho = await atribuirPreAnalise('p1', 'a', { chamar: t.chamar(recusa), reler: t.reler })
				expect(desfecho.tipo === 'FECHA' && desfecho.texto).toBe(
					'Essa pessoa não pode mais receber pré-análises. Não foi possível atualizar a tela. Atualize a página.',
				)
			})
		})

		it('a falha depois do commit relê e fecha, sem convidar a repetir', async () => {
			const erro = new ErroDaApi(500, 'SAIDA_INVALIDA')
			const t = tela()
			const desfecho = await atribuirPreAnalise('p1', 'a', { chamar: t.chamar(erro), reler: t.reler })
			expect(desfecho.tipo).toBe('FECHA')
			expect(desfecho.tipo === 'FECHA' && desfecho.texto).toContain('pode já ter sido concluído')
			expect(desfecho.tipo === 'FECHA' && desfecho.relida).toBe(true)
			expect(t.releituras()).toBe(1)
		})

		it('a falha depois do commit com a releitura caída: fecha com o texto de atualizar e relida falsa', async () => {
			const erro = new ErroDaApi(500, 'SAIDA_INVALIDA')
			const t = tela(false)
			const desfecho = await atribuirPreAnalise('p1', 'a', { chamar: t.chamar(erro), reler: t.reler })
			expect(desfecho.tipo === 'FECHA' && desfecho.relida).toBe(false)
			expect(desfecho.tipo === 'FECHA' && desfecho.texto).toContain('Atualize a página')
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
				'Essa pessoa não pode mais receber pré-análises. Escolha outra. A tela foi atualizada.',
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
