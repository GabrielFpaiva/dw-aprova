import { describe, expect, it } from 'bun:test'
import {
	type DecisaoDaPreAnalise,
	decidirPreAnalise,
	type FatosDaPreAnalise,
	preAnaliseAberta,
} from './preAnaliseAberta'

/**
 * A tabela inteira do E-4: aberta se e só se há documento do onboarding aguardando revisão, nenhuma negociação ativa
 * com correspondente, nenhum processo aberto e a jornada não está RECUSADA. As 16 combinações, escritas à mão. A
 * jornada em EM_ANALISE não entra no predicado (só no nascimento, em `decidirPreAnalise`): cada linha roda com ela
 * verdadeira e falsa, e o resultado é o mesmo.
 */
const TABELA: [Omit<FatosDaPreAnalise, 'jornadaEmAnalise'>, boolean][] = [
	// documentoAguardando, negociacaoComCorrespondente, processoAberto, jornadaRecusada → aberta
	[
		{
			documentoAguardando: true,
			negociacaoComCorrespondente: false,
			processoAberto: false,
			jornadaRecusada: false,
		},
		true,
	],
	[
		{
			documentoAguardando: true,
			negociacaoComCorrespondente: false,
			processoAberto: false,
			jornadaRecusada: true,
		},
		false,
	],
	[
		{
			documentoAguardando: true,
			negociacaoComCorrespondente: false,
			processoAberto: true,
			jornadaRecusada: false,
		},
		false,
	],
	[
		{
			documentoAguardando: true,
			negociacaoComCorrespondente: false,
			processoAberto: true,
			jornadaRecusada: true,
		},
		false,
	],
	[
		{
			documentoAguardando: true,
			negociacaoComCorrespondente: true,
			processoAberto: false,
			jornadaRecusada: false,
		},
		false,
	],
	[
		{
			documentoAguardando: true,
			negociacaoComCorrespondente: true,
			processoAberto: false,
			jornadaRecusada: true,
		},
		false,
	],
	[
		{
			documentoAguardando: true,
			negociacaoComCorrespondente: true,
			processoAberto: true,
			jornadaRecusada: false,
		},
		false,
	],
	[
		{
			documentoAguardando: true,
			negociacaoComCorrespondente: true,
			processoAberto: true,
			jornadaRecusada: true,
		},
		false,
	],
	[
		{
			documentoAguardando: false,
			negociacaoComCorrespondente: false,
			processoAberto: false,
			jornadaRecusada: false,
		},
		false,
	],
	[
		{
			documentoAguardando: false,
			negociacaoComCorrespondente: false,
			processoAberto: false,
			jornadaRecusada: true,
		},
		false,
	],
	[
		{
			documentoAguardando: false,
			negociacaoComCorrespondente: false,
			processoAberto: true,
			jornadaRecusada: false,
		},
		false,
	],
	[
		{
			documentoAguardando: false,
			negociacaoComCorrespondente: false,
			processoAberto: true,
			jornadaRecusada: true,
		},
		false,
	],
	[
		{
			documentoAguardando: false,
			negociacaoComCorrespondente: true,
			processoAberto: false,
			jornadaRecusada: false,
		},
		false,
	],
	[
		{
			documentoAguardando: false,
			negociacaoComCorrespondente: true,
			processoAberto: false,
			jornadaRecusada: true,
		},
		false,
	],
	[
		{
			documentoAguardando: false,
			negociacaoComCorrespondente: true,
			processoAberto: true,
			jornadaRecusada: false,
		},
		false,
	],
	[
		{
			documentoAguardando: false,
			negociacaoComCorrespondente: true,
			processoAberto: true,
			jornadaRecusada: true,
		},
		false,
	],
]

describe('preAnaliseAberta', () => {
	it('cobre as 16 combinações dos quatro fatos', () => {
		expect(new Set(TABELA.map(([f]) => JSON.stringify(f))).size).toBe(16)
	})

	for (const [fatos, aberta] of TABELA) {
		it(`${JSON.stringify(fatos)} → ${aberta ? 'aberta' : 'encerrada'}`, () => {
			expect(preAnaliseAberta({ ...fatos, jornadaEmAnalise: false })).toBe(aberta)
			expect(preAnaliseAberta({ ...fatos, jornadaEmAnalise: true })).toBe(aberta)
		})
	}
})

const X = 'correspondente-x'

const aberta = (correspondenteId: string | null) => ({ aberta: true, correspondenteId })
const encerrada = (correspondenteId: string | null) => ({ aberta: false, correspondenteId })

/**
 * As decisões da reavaliação: (estado gravado × o predicado × o correspondente de antes segue na fila × a jornada em
 * EM_ANALISE) → decisão. `oMesmoSegue` só pesa na reabertura de quem tinha correspondente. A jornada em EM_ANALISE só
 * pesa sem linha: a pré-análise nasce no primeiro envio (E-4); a linha que já existe reabre e encerra pelo predicado
 * em qualquer estado da jornada (por exemplo DOCUMENTOS_PENDENTES depois de um PENDENTE).
 */
const DECISOES: [string, Parameters<typeof decidirPreAnalise>, DecisaoDaPreAnalise][] = [
	['sem linha, deve abrir, jornada em EM_ANALISE', [null, true, false, true], 'ABRIR'],
	['sem linha, deve abrir (oMesmoSegue não pesa)', [null, true, true, true], 'ABRIR'],
	[
		'sem linha, deve abrir, mas a jornada não está em EM_ANALISE (antes do envio)',
		[null, true, false, false],
		'NADA',
	],
	['sem linha, não deve abrir, jornada em EM_ANALISE', [null, false, false, true], 'NADA'],
	['sem linha, não deve abrir, fora de EM_ANALISE', [null, false, false, false], 'NADA'],
	['aberta com correspondente, segue aberta', [aberta(X), true, true, true], 'NADA'],
	[
		'aberta órfã, segue aberta: a reavaliação tenta dar dono (E-3, mantida na E-3b)',
		[aberta(null), true, false, true],
		'ATRIBUIR_ORFA',
	],
	['aberta órfã, segue aberta, fora de EM_ANALISE', [aberta(null), true, false, false], 'ATRIBUIR_ORFA'],
	['aberta com correspondente, deve encerrar', [aberta(X), false, true, true], 'ENCERRAR'],
	[
		'aberta com correspondente, deve encerrar, fora de EM_ANALISE',
		[aberta(X), false, true, false],
		'ENCERRAR',
	],
	['aberta órfã, deve encerrar', [aberta(null), false, false, true], 'ENCERRAR'],
	['encerrada, segue encerrada', [encerrada(X), false, true, true], 'NADA'],
	['encerrada, deve abrir, o mesmo segue', [encerrada(X), true, true, true], 'REABRIR_COM_O_MESMO'],
	[
		'encerrada, deve abrir, o mesmo segue, jornada em DOCUMENTOS_PENDENTES',
		[encerrada(X), true, true, false],
		'REABRIR_COM_O_MESMO',
	],
	['encerrada, deve abrir, o mesmo saiu da fila', [encerrada(X), true, false, true], 'REABRIR_ESCOLHENDO'],
	['encerrada órfã, deve abrir', [encerrada(null), true, true, true], 'REABRIR_ESCOLHENDO'],
	[
		'encerrada órfã, deve abrir, fora de EM_ANALISE',
		[encerrada(null), true, true, false],
		'REABRIR_ESCOLHENDO',
	],
]

describe('decidirPreAnalise', () => {
	for (const [nome, args, decisao] of DECISOES) {
		it(`${nome} → ${decisao}`, () => {
			expect(decidirPreAnalise(...args)).toBe(decisao)
		})
	}
})
