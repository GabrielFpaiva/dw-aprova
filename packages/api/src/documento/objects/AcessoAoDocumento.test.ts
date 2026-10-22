import { describe, expect, it } from 'bun:test'
import { Papel } from '@shared/auth/Papel'
import { alcanca, alcancaParaAnexar, type ContextoDoDocumento } from './AcessoAoDocumento'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const CORRESPONDENTE = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'
const ADMIN = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'
const OUTRO_CORRESPONDENTE = '5f8a2b61-9d3c-4e7a-8b15-6c2d4e9f1a37'

const AGORA = new Date('2026-09-16T12:00:00Z')
const DIA_MS = 24 * 60 * 60 * 1000
const diasAtras = (dias: number) => new Date(AGORA.getTime() - dias * DIA_MS)
/** O prazo que a negociação gravou ao encerrar — 30, o padrão, que é também o do backfill. */
const PRAZO = 30
/** Negociação encerrada há `dias`, com o prazo gravado no encerramento. */
const encerradaHa = (dias: number, prazo = PRAZO) => ({
	acessoDoCorretorAte: new Date(diasAtras(dias).getTime() + prazo * DIA_MS),
})

const como = (id: string, papel: Papel) => ({ id, email: `${papel.toLowerCase()}@dw.com`, papel })

const contexto = (parcial: Partial<ContextoDoDocumento> = {}): ContextoDoDocumento => ({
	clienteId: CLIENTE,
	acessoDoCorretorAte: null,
	corretorDaNegociacaoId: CORRETOR,
	correspondenteDaNegociacaoId: CORRESPONDENTE,
	corretorDaCarteiraId: CORRETOR,
	corretorDoClienteId: null,
	correspondenteDoClienteId: null,
	correspondenteDaPreAnaliseId: null,
	temConcessaoViva: false,
	...parcial,
})

describe('AcessoAoDocumento', () => {
	it('o Gerente alcança qualquer documento, e o motivo diz que foi ele', () => {
		const r = alcanca(como(ADMIN, Papel.GERENTE), contexto(), AGORA)
		expect(r).toEqual({ alcanca: true, porque: 'GERENTE' })
	})

	it('o correspondente alcança os documentos das negociações atribuídas a ele', () => {
		expect(alcanca(como(CORRESPONDENTE, Papel.CORRESPONDENTE), contexto(), AGORA)).toEqual({
			alcanca: true,
			porque: 'ATRIBUIDO',
		})
		expect(
			alcanca(
				como(CORRESPONDENTE, Papel.CORRESPONDENTE),
				contexto({ correspondenteDaNegociacaoId: null }),
				AGORA,
			),
		).toEqual({ alcanca: false, porque: 'FORA_DE_ESCOPO' })
	})

	it('o cliente alcança os seus, e só os seus', () => {
		expect(alcanca(como(CLIENTE, Papel.CLIENTE), contexto(), AGORA)).toEqual({
			alcanca: true,
			porque: 'PROPRIO',
		})
		expect(alcanca(como(ADMIN, Papel.CLIENTE), contexto(), AGORA)).toEqual({
			alcanca: false,
			porque: 'FORA_DE_ESCOPO',
		})
	})

	it('o financeiro não alcança documento nenhum (task 68)', () => {
		expect(alcanca(como(ADMIN, Papel.FINANCEIRO), contexto(), AGORA)).toEqual({
			alcanca: false,
			porque: 'FORA_DE_ESCOPO',
		})
	})

	it('o corretor alcança enquanto a negociação estiver aberta', () => {
		const r = alcanca(como(CORRETOR, Papel.CORRETOR), contexto(), AGORA)
		expect(r).toEqual({ alcanca: true, porque: 'NEGOCIACAO_ABERTA' })
	})

	it('corretor de outra negociação não alcança, aberta ou não', () => {
		expect(alcanca(como(OUTRO_CORRETOR, Papel.CORRETOR), contexto(), AGORA)).toEqual({
			alcanca: false,
			porque: 'FORA_DE_ESCOPO',
		})
		expect(alcanca(como(OUTRO_CORRETOR, Papel.CORRETOR), contexto(encerradaHa(90)), AGORA)).toEqual({
			alcanca: false,
			porque: 'FORA_DE_ESCOPO',
		})
	})

	/**
	 * A fronteira. Dia 30 alcança, dia 31 não. Se esta linha mudar sem a DW pedir, o produto
	 * passou a guardar acesso a documento por mais tempo do que prometeu na tela B09.
	 */
	it('dia 30 depois do encerramento ainda alcança', () => {
		const r = alcanca(como(CORRETOR, Papel.CORRETOR), contexto(encerradaHa(PRAZO)), AGORA)
		expect(r).toEqual({ alcanca: true, porque: 'DENTRO_DO_PRAZO' })
	})

	it('dia 31 não alcança mais', () => {
		const r = alcanca(como(CORRETOR, Papel.CORRETOR), contexto(encerradaHa(PRAZO + 1)), AGORA)
		expect(r).toEqual({ alcanca: false, porque: 'PRAZO_EXPIRADO' })
	})

	/**
	 * O prazo é o que a negociação gravou ao encerrar, não o que a `G05` diz hoje: encerrada com
	 * 15 dias, no dia 20 já não alcança; encerrada com 45, no dia 40 ainda alcança. É o que faz
	 * "mudar prazo não mexe no que já está em andamento" ser verdade.
	 */
	it('vale o prazo gravado no encerramento, para menos e para mais', () => {
		const corretor = como(CORRETOR, Papel.CORRETOR)
		expect(alcanca(corretor, contexto(encerradaHa(20, 15)), AGORA)).toEqual({
			alcanca: false,
			porque: 'PRAZO_EXPIRADO',
		})
		expect(alcanca(corretor, contexto(encerradaHa(40, 45)), AGORA)).toEqual({
			alcanca: true,
			porque: 'DENTRO_DO_PRAZO',
		})
	})

	it('a concessão do administrador devolve o acesso depois do prazo', () => {
		const r = alcanca(
			como(CORRETOR, Papel.CORRETOR),
			contexto({ ...encerradaHa(90), temConcessaoViva: true }),
			AGORA,
		)
		expect(r).toEqual({ alcanca: true, porque: 'CONCESSAO' })
	})

	/**
	 * Documento do onboarding: não existe `encerradaEm` de onde contar. Contar 30 dias do
	 * upload fecharia o acesso no meio de uma análise da Caixa, que passa de dez dias.
	 */
	it('sem negociação, o corretor alcança enquanto for dono da carteira', () => {
		const semNegociacao = contexto({
			corretorDaNegociacaoId: null,
			correspondenteDaNegociacaoId: null,
			corretorDaCarteiraId: CORRETOR,
		})

		expect(alcanca(como(CORRETOR, Papel.CORRETOR), semNegociacao, AGORA)).toEqual({
			alcanca: true,
			porque: 'CARTEIRA',
		})
		expect(alcanca(como(OUTRO_CORRETOR, Papel.CORRETOR), semNegociacao, AGORA)).toEqual({
			alcanca: false,
			porque: 'FORA_DE_ESCOPO',
		})
	})

	/**
	 * Documento do onboarding: não tem negociação a comparar. Revisa quem está com a negociação
	 * **ativa** do cliente — o mesmo recorte de `EscopoDeClientes` (`ATRIBUIDOS`). Fase 1B da spec
	 * `2026-09-23-hub-sem-admin-design.md`: sem isto o documento que o cliente mandou pelo app não
	 * chega a correspondente nenhum.
	 */
	it('sem negociação, o correspondente alcança se está com a negociação ativa do cliente', () => {
		const correspondente = como(CORRESPONDENTE, Papel.CORRESPONDENTE)
		const semNegociacao = (correspondenteDoClienteId: string | null) =>
			contexto({
				corretorDaNegociacaoId: null,
				correspondenteDaNegociacaoId: null,
				correspondenteDoClienteId,
			})

		expect(alcanca(correspondente, semNegociacao(CORRESPONDENTE), AGORA)).toEqual({
			alcanca: true,
			porque: 'ATRIBUIDO',
		})
		expect(alcanca(correspondente, semNegociacao(OUTRO_CORRESPONDENTE), AGORA)).toEqual({
			alcanca: false,
			porque: 'FORA_DE_ESCOPO',
		})
		expect(alcanca(correspondente, semNegociacao(null), AGORA)).toEqual({
			alcanca: false,
			porque: 'FORA_DE_ESCOPO',
		})
	})

	/**
	 * Documento de negociação continua regido pela negociação dele. Ser o correspondente da ativa não
	 * abre o documento de uma negociação antiga, que foi de outro.
	 */
	it('com negociação, vale o correspondente dela, não o da negociação ativa do cliente', () => {
		const r = alcanca(
			como(CORRESPONDENTE, Papel.CORRESPONDENTE),
			contexto({
				correspondenteDaNegociacaoId: OUTRO_CORRESPONDENTE,
				correspondenteDoClienteId: CORRESPONDENTE,
			}),
			AGORA,
		)
		expect(r).toEqual({ alcanca: false, porque: 'FORA_DE_ESCOPO' })
	})

	/**
	 * Um dono só no onboarding: com negociação ativa, o documento sem negociação é do corretor dela —
	 * o da carteira, se for outro, deixa de alcançar. Sem negociação ativa, vale a carteira (leitura),
	 * como no teste acima.
	 */
	it('sem negociação no documento, a negociação ativa do cliente decide o corretor', () => {
		const doOnboarding = contexto({
			corretorDaNegociacaoId: null,
			correspondenteDaNegociacaoId: null,
			corretorDaCarteiraId: OUTRO_CORRETOR,
			corretorDoClienteId: CORRETOR,
		})

		expect(alcanca(como(CORRETOR, Papel.CORRETOR), doOnboarding, AGORA)).toEqual({
			alcanca: true,
			porque: 'NEGOCIACAO_ABERTA',
		})
		expect(alcanca(como(OUTRO_CORRETOR, Papel.CORRETOR), doOnboarding, AGORA)).toEqual({
			alcanca: false,
			porque: 'FORA_DE_ESCOPO',
		})
	})

	/**
	 * Task 106.5 (C-E5): o correspondente da pré-análise **aberta** do cliente alcança os documentos do onboarding dele.
	 * `correspondenteDaPreAnaliseId` já chega nulo quando a pré-análise está encerrada, é órfã ou não existe, e quando o
	 * documento tem negociação (`contextoDoDocumento`); a regra daqui só não deixa o campo abrir documento de negociação.
	 */
	describe('pré-análise (task 106.5)', () => {
		const correspondente = como(CORRESPONDENTE, Papel.CORRESPONDENTE)
		const doOnboarding = (parcial: Partial<ContextoDoDocumento>) =>
			contexto({ corretorDaNegociacaoId: null, correspondenteDaNegociacaoId: null, ...parcial })

		it('o correspondente da pré-análise aberta alcança o documento do onboarding, com o motivo dela', () => {
			expect(
				alcanca(correspondente, doOnboarding({ correspondenteDaPreAnaliseId: CORRESPONDENTE }), AGORA),
			).toEqual({ alcanca: true, porque: 'PRE_ANALISE' })
		})

		it('outro correspondente, ou a pré-análise encerrada, órfã ou ausente (campo nulo), fica fora', () => {
			for (const correspondenteDaPreAnaliseId of [OUTRO_CORRESPONDENTE, null]) {
				expect(alcanca(correspondente, doOnboarding({ correspondenteDaPreAnaliseId }), AGORA)).toEqual({
					alcanca: false,
					porque: 'FORA_DE_ESCOPO',
				})
			}
		})

		it('documento com negociação não abre pela pré-análise', () => {
			expect(
				alcanca(
					correspondente,
					contexto({
						correspondenteDaNegociacaoId: OUTRO_CORRESPONDENTE,
						correspondenteDaPreAnaliseId: CORRESPONDENTE,
					}),
					AGORA,
				),
			).toEqual({ alcanca: false, porque: 'FORA_DE_ESCOPO' })
		})

		it('com a negociação ativa dele também, o motivo é a negociação', () => {
			expect(
				alcanca(
					correspondente,
					doOnboarding({
						correspondenteDoClienteId: CORRESPONDENTE,
						correspondenteDaPreAnaliseId: CORRESPONDENTE,
					}),
					AGORA,
				),
			).toEqual({ alcanca: true, porque: 'ATRIBUIDO' })
		})

		it('a pré-análise de outro não tira o alcance de quem está com a negociação ativa', () => {
			expect(
				alcanca(
					correspondente,
					doOnboarding({
						correspondenteDoClienteId: CORRESPONDENTE,
						correspondenteDaPreAnaliseId: OUTRO_CORRESPONDENTE,
					}),
					AGORA,
				),
			).toEqual({ alcanca: true, porque: 'ATRIBUIDO' })
		})

		it('o campo não dá alcance a outro papel', () => {
			const doCorretor = doOnboarding({ corretorDaCarteiraId: null, correspondenteDaPreAnaliseId: CORRETOR })
			expect(alcanca(como(CORRETOR, Papel.CORRETOR), doCorretor, AGORA).alcanca).toBe(false)
			expect(alcanca(como(CORRETOR, Papel.FINANCEIRO), doCorretor, AGORA).alcanca).toBe(false)
		})
	})
})

/** Review da #201: anexar é escrita, e a leitura do Gerente (decisão 11) não pode virar escrita em tudo. */
describe('alcancaParaAnexar', () => {
	const gerente = como(ADMIN, Papel.GERENTE)

	it('o Gerente anexa em negociação viva de qualquer carteira', () => {
		expect(alcancaParaAnexar(gerente, contexto({ corretorDaNegociacaoId: OUTRO_CORRETOR }), AGORA)).toBe(true)
	})

	it('o Gerente não anexa em negociação encerrada, nem dentro do prazo de acesso do corretor', () => {
		expect(alcancaParaAnexar(gerente, contexto(encerradaHa(5)), AGORA)).toBe(false)
		expect(alcancaParaAnexar(gerente, contexto(encerradaHa(60)), AGORA)).toBe(false)
	})

	it('o corretor segue a regra de leitura: anexa na dele dentro do prazo, não na de outro', () => {
		expect(alcancaParaAnexar(como(CORRETOR, Papel.CORRETOR), contexto(encerradaHa(5)), AGORA)).toBe(true)
		expect(alcancaParaAnexar(como(CORRETOR, Papel.CORRETOR), contexto(encerradaHa(60)), AGORA)).toBe(false)
		expect(alcancaParaAnexar(como(OUTRO_CORRETOR, Papel.CORRETOR), contexto(), AGORA)).toBe(false)
	})
})
