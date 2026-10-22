import { describe, expect, it } from 'bun:test'
import {
	type DecisaoDaPreAnalise,
	decidirPreAnalise,
	type FatosDaPreAnalise,
	preAnaliseAberta,
} from './preAnaliseAberta'

/**
 * A tabela inteira do E-4: aberta se e só se há documento do onboarding aguardando revisão, nenhuma negociação ativa
 * com correspondente, nenhum processo aberto e a jornada não está RECUSADA. As 16 combinações, escritas à mão.
 */
const TABELA: [FatosDaPreAnalise, boolean][] = [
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
			expect(preAnaliseAberta(fatos)).toBe(aberta)
		})
	}
})

const X = 'correspondente-x'

/**
 * As decisões da reavaliação: (estado gravado × o predicado × o correspondente de antes segue na fila) → decisão.
 * `oMesmoSegue` só pesa na reabertura de quem tinha correspondente; nas outras linhas o valor não muda nada.
 */
const DECISOES: [string, Parameters<typeof decidirPreAnalise>, DecisaoDaPreAnalise][] = [
	['sem linha, deve abrir', [null, true, false], 'ABRIR'],
	['sem linha, deve abrir (oMesmoSegue não pesa)', [null, true, true], 'ABRIR'],
	['sem linha, não deve abrir', [null, false, false], 'NADA'],
	['aberta com correspondente, segue aberta', [{ aberta: true, correspondenteId: X }, true, true], 'NADA'],
	[
		'aberta órfã, segue aberta: a reavaliação tenta dar dono (E-3, mantida na E-3b)',
		[{ aberta: true, correspondenteId: null }, true, false],
		'ATRIBUIR_ORFA',
	],
	[
		'aberta com correspondente, deve encerrar',
		[{ aberta: true, correspondenteId: X }, false, true],
		'ENCERRAR',
	],
	['aberta órfã, deve encerrar', [{ aberta: true, correspondenteId: null }, false, false], 'ENCERRAR'],
	['encerrada, segue encerrada', [{ aberta: false, correspondenteId: X }, false, true], 'NADA'],
	[
		'encerrada, deve abrir, o mesmo segue',
		[{ aberta: false, correspondenteId: X }, true, true],
		'REABRIR_COM_O_MESMO',
	],
	[
		'encerrada, deve abrir, o mesmo saiu da fila',
		[{ aberta: false, correspondenteId: X }, true, false],
		'REABRIR_ESCOLHENDO',
	],
	[
		'encerrada órfã, deve abrir',
		[{ aberta: false, correspondenteId: null }, true, true],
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
