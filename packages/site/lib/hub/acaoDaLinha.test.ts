import { describe, expect, it } from 'bun:test'
import {
	type AcaoDoCorretor,
	type AcaoDoGerente,
	acoesDoLeadDoCorretor,
	acoesDoLeadDoGerente,
	type EntradaDoCorretor,
	type EntradaDoGerente,
	urgenciaDoLead,
} from './acaoDaLinha'

/** A A02 sem nenhuma ação disponível: cada caso liga só o que a linha da tabela da L-2 pede. */
const gerente = (parcial: Partial<EntradaDoGerente> = {}): EntradaDoGerente => ({
	temTriagem: false,
	triagem: null,
	delegadaA: null,
	acaoDeEnvio: null,
	acaoDeVinculo: false,
	...parcial,
})

const corretor = (parcial: Partial<EntradaDoCorretor> = {}): EntradaDoCorretor => ({
	estado: 'NOVO',
	contato: null,
	podeLiberar: false,
	podeEncerrar: false,
	podeInformarCpf: false,
	...parcial,
})

const CONTATO = (rotulo: string): AcaoDoCorretor => ({ tipo: 'CONTATO', rotulo })
const LIBERAR: AcaoDoCorretor = { tipo: 'LIBERAR' }
const INFORMAR_CPF: AcaoDoCorretor = { tipo: 'INFORMAR_CPF' }
const ENCERRAR: AcaoDoCorretor = { tipo: 'ENCERRAR' }

describe('acoesDoLeadDoGerente (L-2)', () => {
	describe('a disponibilidade de cada ação', () => {
		it('TRIAR: com a coluna de triagem e sem triagem encerrada', () => {
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: true, triagem: { encerrada: false } }))).toEqual({
				principal: 'TRIAR',
				menu: [],
			})
			// sem triagem alguma (null) também oferece Triar; o Delegar vai junto no menu
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: true })).principal).toBe('TRIAR')
		})

		it('TRIAR: triagem encerrada ou coluna de triagem desligada não oferece Triar', () => {
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: true, triagem: { encerrada: true } }))).toEqual({
				principal: null,
				menu: [],
			})
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: false, triagem: { encerrada: false } }))).toEqual({
				principal: null,
				menu: [],
			})
		})

		it('DELEGAR: só com triagem ligada, sem triagem e sem delegação, e nunca é a principal', () => {
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: true }))).toEqual({
				principal: 'TRIAR',
				menu: ['DELEGAR'],
			})
			// com triagem em andamento, com triagem encerrada ou já delegada, não
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: true, triagem: { encerrada: false } })).menu).toEqual(
				[],
			)
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: true, triagem: { encerrada: true } })).menu).toEqual(
				[],
			)
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: true, delegadaA: 'Ana' })).menu).not.toContain(
				'DELEGAR',
			)
			// com a coluna de triagem desligada, não
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: false }))).toEqual({ principal: null, menu: [] })
		})

		it('RETOMAR: só com triagem ligada e delegação viva; com a coluna desligada não', () => {
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: true, delegadaA: 'Ana' })).principal).toBe('RETOMAR')
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: false, delegadaA: 'Ana' }))).toEqual({
				principal: null,
				menu: [],
			})
		})

		/**
		 * L-2 lê `delegadaA !== null`: a string vazia é uma delegação viva, e não "sem delegação". A tela que lê
		 * `delegadaA` como verdadeiro/falso (o lote "Delegar (n)", o "com X", o Retomar) discordaria da regra.
		 */
		it('delegadaA vazio conta como delegada', () => {
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: true, delegadaA: '' }))).toEqual({
				principal: 'RETOMAR',
				menu: ['TRIAR'],
			})
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: true, delegadaA: '' })).menu).not.toContain('DELEGAR')
		})

		it('ENVIAR: com "Enviar ao corretor"', () => {
			expect(acoesDoLeadDoGerente(gerente({ acaoDeEnvio: 'Enviar ao corretor' }))).toEqual({
				principal: 'ENVIAR',
				menu: [],
			})
		})

		it('REDISTRIBUIR: com "Redistribuir", só no menu: nunca é a principal', () => {
			expect(acoesDoLeadDoGerente(gerente({ acaoDeEnvio: 'Redistribuir' }))).toEqual({
				principal: null,
				menu: ['REDISTRIBUIR'],
			})
		})

		it('VINCULAR: com o vínculo disponível, só no menu: nunca é a principal', () => {
			expect(acoesDoLeadDoGerente(gerente({ acaoDeVinculo: true }))).toEqual({
				principal: null,
				menu: ['VINCULAR'],
			})
		})

		it('nenhuma disponível: sem principal e menu vazio (sem botão ⋯)', () => {
			expect(acoesDoLeadDoGerente(gerente())).toEqual({ principal: null, menu: [] })
		})
	})

	describe('a principal e a ordem do menu', () => {
		it('sem triagem e sem corretor: ENVIAR é a principal e TRIAR vai ao menu', () => {
			expect(acoesDoLeadDoGerente(gerente({ temTriagem: true, acaoDeEnvio: 'Enviar ao corretor' }))).toEqual({
				principal: 'ENVIAR',
				menu: ['TRIAR', 'DELEGAR'],
			})
		})

		it('delegada: RETOMAR vence ENVIAR e TRIAR, que vão ao menu nessa ordem', () => {
			expect(
				acoesDoLeadDoGerente(
					gerente({ temTriagem: true, delegadaA: 'Ana', acaoDeEnvio: 'Enviar ao corretor' }),
				),
			).toEqual({ principal: 'RETOMAR', menu: ['TRIAR', 'ENVIAR'] })
		})

		it('triagem em andamento com envio: ENVIAR vence TRIAR', () => {
			expect(
				acoesDoLeadDoGerente(
					gerente({ temTriagem: true, triagem: { encerrada: false }, acaoDeEnvio: 'Enviar ao corretor' }),
				),
			).toEqual({ principal: 'ENVIAR', menu: ['TRIAR'] })
		})

		it('com Redistribuir e triagem em andamento: TRIAR é a principal e REDISTRIBUIR vai ao menu', () => {
			expect(
				acoesDoLeadDoGerente(
					gerente({ temTriagem: true, triagem: { encerrada: false }, acaoDeEnvio: 'Redistribuir' }),
				),
			).toEqual({ principal: 'TRIAR', menu: ['REDISTRIBUIR'] })
		})

		it('Redistribuir sem triagem: a linha fica sem botão visível e o menu leva Redistribuir', () => {
			expect(
				acoesDoLeadDoGerente(
					gerente({ temTriagem: true, triagem: { encerrada: true }, acaoDeEnvio: 'Redistribuir' }),
				),
			).toEqual({ principal: null, menu: ['REDISTRIBUIR'] })
		})

		it('tudo disponível, sem delegação: ordem do menu TRIAR, DELEGAR, VINCULAR', () => {
			expect(
				acoesDoLeadDoGerente(
					gerente({ temTriagem: true, acaoDeEnvio: 'Enviar ao corretor', acaoDeVinculo: true }),
				),
			).toEqual({ principal: 'ENVIAR', menu: ['TRIAR', 'DELEGAR', 'VINCULAR'] })
		})

		it('tudo disponível, com delegação: ordem do menu TRIAR, ENVIAR, VINCULAR', () => {
			expect(
				acoesDoLeadDoGerente(
					gerente({
						temTriagem: true,
						delegadaA: 'Ana',
						acaoDeEnvio: 'Enviar ao corretor',
						acaoDeVinculo: true,
					}),
				),
			).toEqual({ principal: 'RETOMAR', menu: ['TRIAR', 'ENVIAR', 'VINCULAR'] })
		})

		it('Redistribuir com vínculo: os dois só no menu, na ordem REDISTRIBUIR, VINCULAR', () => {
			expect(acoesDoLeadDoGerente(gerente({ acaoDeEnvio: 'Redistribuir', acaoDeVinculo: true }))).toEqual({
				principal: null,
				menu: ['REDISTRIBUIR', 'VINCULAR'],
			})
		})

		it('a principal nunca repete no menu e DELEGAR, REDISTRIBUIR e VINCULAR nunca são principais', () => {
			const triagens = [null, { encerrada: false }, { encerrada: true }]
			const envios = [null, 'Enviar ao corretor', 'Redistribuir'] as const
			const nuncaPrincipais: AcaoDoGerente[] = ['DELEGAR', 'REDISTRIBUIR', 'VINCULAR']
			for (const temTriagem of [true, false])
				for (const triagem of triagens)
					for (const delegadaA of [null, 'Ana'])
						for (const acaoDeEnvio of envios)
							for (const acaoDeVinculo of [true, false]) {
								const { principal, menu } = acoesDoLeadDoGerente({
									temTriagem,
									triagem,
									delegadaA,
									acaoDeEnvio,
									acaoDeVinculo,
								})
								if (principal !== null) expect(menu).not.toContain(principal)
								expect(nuncaPrincipais).not.toContain(principal as AcaoDoGerente)
							}
		})
	})
})

describe('acoesDoLeadDoCorretor (L-3)', () => {
	describe('NOVO e CONTATO_PENDENTE: o contato é a principal, se houver', () => {
		for (const estado of ['NOVO', 'CONTATO_PENDENTE'])
			it(`${estado} com contato: CONTATO é a principal`, () => {
				expect(acoesDoLeadDoCorretor(corretor({ estado, contato: 'Marcar contato realizado' }))).toEqual({
					principal: CONTATO('Marcar contato realizado'),
					menu: [],
				})
			})

		for (const estado of ['NOVO', 'CONTATO_PENDENTE'])
			it(`${estado} com contato e com Liberar, Informar CPF e Encerrar: Liberar não vence o contato, o menu segue a ordem`, () => {
				expect(
					acoesDoLeadDoCorretor(
						corretor({
							estado,
							contato: 'Marcar contato realizado',
							podeLiberar: true,
							podeInformarCpf: true,
							podeEncerrar: true,
						}),
					),
				).toEqual({
					principal: CONTATO('Marcar contato realizado'),
					menu: [LIBERAR, INFORMAR_CPF, ENCERRAR],
				})
			})

		for (const estado of ['NOVO', 'CONTATO_PENDENTE'])
			it(`${estado} sem contato e com Liberar: sem principal e Liberar no menu`, () => {
				expect(acoesDoLeadDoCorretor(corretor({ estado, contato: null, podeLiberar: true }))).toEqual({
					principal: null,
					menu: [LIBERAR],
				})
			})
	})

	describe('CONTATO_REALIZADO e EM_AVALIACAO: Liberar, se puder; senão o contato', () => {
		for (const estado of ['CONTATO_REALIZADO', 'EM_AVALIACAO']) {
			it(`${estado} com Liberar e com contato: LIBERAR é a principal e CONTATO vai ao menu`, () => {
				expect(
					acoesDoLeadDoCorretor(corretor({ estado, contato: 'Enviar para avaliação', podeLiberar: true })),
				).toEqual({ principal: LIBERAR, menu: [CONTATO('Enviar para avaliação')] })
			})

			it(`${estado} sem Liberar e com contato: CONTATO é a principal`, () => {
				expect(acoesDoLeadDoCorretor(corretor({ estado, contato: 'Enviar para avaliação' }))).toEqual({
					principal: CONTATO('Enviar para avaliação'),
					menu: [],
				})
			})

			it(`${estado} com Liberar e sem contato: LIBERAR é a principal`, () => {
				expect(acoesDoLeadDoCorretor(corretor({ estado, podeLiberar: true }))).toEqual({
					principal: LIBERAR,
					menu: [],
				})
			})

			it(`${estado} sem Liberar e sem contato: sem principal`, () => {
				expect(acoesDoLeadDoCorretor(corretor({ estado }))).toEqual({ principal: null, menu: [] })
			})

			it(`${estado} com tudo: LIBERAR principal, menu CONTATO, INFORMAR_CPF, ENCERRAR`, () => {
				expect(
					acoesDoLeadDoCorretor(
						corretor({
							estado,
							contato: 'Enviar para avaliação',
							podeLiberar: true,
							podeInformarCpf: true,
							podeEncerrar: true,
						}),
					),
				).toEqual({
					principal: LIBERAR,
					menu: [CONTATO('Enviar para avaliação'), INFORMAR_CPF, ENCERRAR],
				})
			})
		}
	})

	describe('RECUPERADO e SEM_POSSIBILIDADE: sem principal', () => {
		it('SEM_POSSIBILIDADE não tem principal e Reabrir vai ao menu', () => {
			expect(
				acoesDoLeadDoCorretor(
					corretor({ estado: 'SEM_POSSIBILIDADE', contato: 'Reabrir', podeLiberar: true }),
				),
			).toEqual({ principal: null, menu: [CONTATO('Reabrir'), LIBERAR] })
		})

		it('SEM_POSSIBILIDADE sem contato e sem outras ações: sem principal e sem menu', () => {
			expect(acoesDoLeadDoCorretor(corretor({ estado: 'SEM_POSSIBILIDADE' }))).toEqual({
				principal: null,
				menu: [],
			})
		})

		it('RECUPERADO não tem principal, mesmo com contato e com Liberar; as disponíveis vão ao menu', () => {
			expect(
				acoesDoLeadDoCorretor(
					corretor({
						estado: 'RECUPERADO',
						contato: 'Registrar contato',
						podeLiberar: true,
						podeInformarCpf: true,
						podeEncerrar: true,
					}),
				),
			).toEqual({
				principal: null,
				menu: [CONTATO('Registrar contato'), LIBERAR, INFORMAR_CPF, ENCERRAR],
			})
		})
	})

	describe('o menu', () => {
		it('Encerrar nunca é a principal: sozinho, vai ao menu em qualquer estado', () => {
			for (const estado of [
				'NOVO',
				'CONTATO_PENDENTE',
				'CONTATO_REALIZADO',
				'EM_AVALIACAO',
				'RECUPERADO',
				'SEM_POSSIBILIDADE',
			])
				expect(acoesDoLeadDoCorretor(corretor({ estado, podeEncerrar: true }))).toEqual({
					principal: null,
					menu: [ENCERRAR],
				})
		})

		it('Informar CPF nunca é a principal: sozinho, vai ao menu em qualquer estado', () => {
			for (const estado of [
				'NOVO',
				'CONTATO_PENDENTE',
				'CONTATO_REALIZADO',
				'EM_AVALIACAO',
				'RECUPERADO',
				'SEM_POSSIBILIDADE',
			])
				expect(acoesDoLeadDoCorretor(corretor({ estado, podeInformarCpf: true }))).toEqual({
					principal: null,
					menu: [INFORMAR_CPF],
				})
		})

		it('o contato vazio ("") é sem contato', () => {
			expect(acoesDoLeadDoCorretor(corretor({ estado: 'NOVO', contato: '' }))).toEqual({
				principal: null,
				menu: [],
			})
		})

		/** O rótulo vem de `rotuloDoContato`, que nunca devolve só espaços; a regra aqui é só "tem rótulo". */
		it('contato só de espaços é rótulo', () => {
			expect(acoesDoLeadDoCorretor(corretor({ estado: 'NOVO', contato: '  ' }))).toEqual({
				principal: CONTATO('  '),
				menu: [],
			})
		})

		it('Encerrar é sempre o último do menu', () => {
			const { menu } = acoesDoLeadDoCorretor(
				corretor({
					estado: 'EM_AVALIACAO',
					contato: 'Registrar contato',
					podeLiberar: false,
					podeInformarCpf: true,
					podeEncerrar: true,
				}),
			)
			expect(menu.at(-1)).toEqual(ENCERRAR)
		})
	})

	describe('estado que o site não conhece (a API subiu antes)', () => {
		it('sem principal, e o menu leva as disponíveis na ordem', () => {
			expect(
				acoesDoLeadDoCorretor(
					corretor({
						estado: 'ESTADO_NOVO_DA_API',
						contato: 'Registrar contato',
						podeLiberar: true,
						podeInformarCpf: true,
						podeEncerrar: true,
					}),
				),
			).toEqual({ principal: null, menu: [CONTATO('Registrar contato'), LIBERAR, INFORMAR_CPF, ENCERRAR] })
		})
	})
})

describe('urgenciaDoLead (L-4)', () => {
	it('vencendo o prazo com o prazo de contato: urgente, e o "prazo era N d"', () => {
		expect(urgenciaDoLead(true, 3)).toEqual({ urgente: true, prazoEraDias: 3 })
		expect(urgenciaDoLead(true, 1)).toEqual({ urgente: true, prazoEraDias: 1 })
	})

	it('sem vencendoOPrazo não há nada: nem urgência nem "prazo era", ainda que o prazo venha', () => {
		expect(urgenciaDoLead(false, 3)).toEqual({ urgente: false, prazoEraDias: null })
		expect(urgenciaDoLead(undefined, 3)).toEqual({ urgente: false, prazoEraDias: null })
	})

	it('sem prazoDeContatoDias na leitura: a urgência sem o "prazo era"', () => {
		expect(urgenciaDoLead(true, undefined)).toEqual({ urgente: true, prazoEraDias: null })
		expect(urgenciaDoLead(true, null)).toEqual({ urgente: true, prazoEraDias: null })
	})

	it('prazo de contato zero ou não inteiro não dá o prazo era', () => {
		for (const prazo of [0, -0, -1, 1.5, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])
			expect(urgenciaDoLead(true, prazo)).toEqual({ urgente: true, prazoEraDias: null })
	})

	/** A leitura vem da rede: um prazo que chega como texto ou objeto não é um número de dias. */
	it('prazo não numérico não dá prazo era', () => {
		for (const prazo of ['3', '', 'abc', {}, []])
			expect(urgenciaDoLead(true, prazo as unknown as number)).toEqual({ urgente: true, prazoEraDias: null })
	})

	it('sem urgência e sem prazo: nada', () => {
		expect(urgenciaDoLead(false, null)).toEqual({ urgente: false, prazoEraDias: null })
		expect(urgenciaDoLead(undefined, undefined)).toEqual({ urgente: false, prazoEraDias: null })
	})
})
