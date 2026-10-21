import { describe, expect, it } from 'bun:test'
import type { Jornada } from '../api/tipos'
import {
	anteriorDosDocumentos,
	linhasDoResumo,
	passoDosDocumentos,
	progressoDosDocumentos,
	vagasDaRenda,
} from './passos'

const j = (p: Partial<Jornada>): Jornada =>
	({
		estado: 'DOCUMENTOS_PENDENTES',
		telaAtual: '05C-documentos-clt',
		tipoRenda: 'FORMAL',
		documentosEnviados: 0,
		documentosExigidos: 2,
		comprovanteEnviado: false,
		devolvidos: [],
		faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 2 }],
		...p,
	}) as Jornada

describe('o passo dentro dos documentos (frente 4)', () => {
	it('faltam contracheques: 05C', () => expect(passoDosDocumentos(j({}))).toBe('CONTRACHEQUE'))

	it('falta o extrato (#297): 05D, depois dos contracheques quando faltam os dois', () => {
		expect(passoDosDocumentos(j({ faltamDaRenda: [{ tipo: 'EXTRATO_BANCARIO', faltam: 1 }] }))).toBe(
			'EXTRATO_BANCARIO',
		)
		expect(
			passoDosDocumentos(
				j({
					faltamDaRenda: [
						{ tipo: 'EXTRATO_BANCARIO', faltam: 1 },
						{ tipo: 'CONTRACHEQUE', faltam: 1 },
					],
				}),
			),
		).toBe('CONTRACHEQUE')
	})

	it('a renda completa, sem comprovante: 05E', () =>
		expect(passoDosDocumentos(j({ documentosEnviados: 2, faltamDaRenda: [] }))).toBe('comprovante'))

	it('o informal de hoje (sem documento de renda na entrada) vai direto ao comprovante', () =>
		expect(passoDosDocumentos(j({ tipoRenda: 'INFORMAL', documentosExigidos: 0, faltamDaRenda: [] }))).toBe(
			'comprovante',
		))

	it('tudo enviado: o resumo (05F)', () =>
		expect(passoDosDocumentos(j({ faltamDaRenda: [], comprovanteEnviado: true }))).toBe('resumo'))

	it('com devolvido, a 05I vem primeiro', () =>
		expect(passoDosDocumentos(j({ devolvidos: [{ tipo: 'CONTRACHEQUE', motivo: 'Cortado' }] }))).toBe(
			'devolvidos',
		))

	it('a API sem o faltamDaRenda conta pelo contador', () => {
		expect(passoDosDocumentos(j({ faltamDaRenda: undefined, documentosEnviados: 1 }))).toBe('CONTRACHEQUE')
		expect(passoDosDocumentos(j({ faltamDaRenda: undefined, documentosEnviados: 2 }))).toBe('comprovante')
	})
})

describe('a barra dos documentos', () => {
	it('conta a identidade, a renda e o comprovante, como no desenho', () => {
		// 05C com um contracheque enviado: "2 de 4"
		expect(progressoDosDocumentos(j({ faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 1 }] }))).toEqual({
			enviados: 2,
			total: 4,
		})
		// 05F: "4 de 4"
		expect(progressoDosDocumentos(j({ faltamDaRenda: [], comprovanteEnviado: true }))).toEqual({
			enviados: 4,
			total: 4,
		})
		// 05D do informal com o extrato: "1 de 3"
		expect(
			progressoDosDocumentos(
				j({
					tipoRenda: 'INFORMAL',
					documentosExigidos: 1,
					faltamDaRenda: [{ tipo: 'EXTRATO_BANCARIO', faltam: 1 }],
				}),
			),
		).toEqual({ enviados: 1, total: 3 })
	})
})

describe('as vagas da renda', () => {
	it('dois contracheques, o mais recente primeiro; um extrato', () => {
		expect(vagasDaRenda('CONTRACHEQUE', j({ faltamDaRenda: [{ tipo: 'CONTRACHEQUE', faltam: 1 }] }))).toEqual(
			[
				{ nome: 'Contracheque mais recente', enviado: true },
				{ nome: 'Contracheque anterior', enviado: false },
			],
		)
		expect(vagasDaRenda('EXTRATO_BANCARIO', j({ faltamDaRenda: [] }))).toEqual([
			{ nome: 'Extrato bancário', enviado: true },
		])
	})
})

describe('o resumo (05F)', () => {
	it('carteira assinada: identidade, contracheques e comprovante', () =>
		expect(
			linhasDoResumo(j({ faltamDaRenda: [], comprovanteEnviado: true })).map(l => [l.nome, l.situacao]),
		).toEqual([
			['Documento de identidade', 'Confirmado'],
			['Contracheques', '2 enviados'],
			['Comprovante de residência', 'Enviado'],
		]))

	it('sem carteira, com o extrato pedido (toWmL): o extrato no lugar dos contracheques', () =>
		expect(
			linhasDoResumo(
				j({ tipoRenda: 'INFORMAL', documentosExigidos: 1, faltamDaRenda: [], comprovanteEnviado: true }),
			).map(l => l.nome),
		).toEqual(['Documento de identidade', 'Extrato bancário', 'Comprovante de residência']))

	it('as duas rendas: contracheques e extrato', () =>
		expect(
			linhasDoResumo(
				j({
					tipoRenda: 'FORMAL_E_INFORMAL',
					documentosExigidos: 3,
					faltamDaRenda: [],
					comprovanteEnviado: true,
				}),
			).map(l => l.nome),
		).toEqual(['Documento de identidade', 'Contracheques', 'Extrato bancário', 'Comprovante de residência']))

	it('o informal sem documento de renda na entrada (antes da #297) não mostra extrato', () =>
		expect(
			linhasDoResumo(
				j({ tipoRenda: 'INFORMAL', documentosExigidos: 0, faltamDaRenda: [], comprovanteEnviado: true }),
			).map(l => l.nome),
		).toEqual(['Documento de identidade', 'Comprovante de residência']))
})

describe('a seta dos documentos', () => {
	const ambas = j({
		tipoRenda: 'FORMAL_E_INFORMAL',
		documentosExigidos: 3,
		faltamDaRenda: [],
		comprovanteEnviado: true,
	})
	it('a 05C volta à 05B; a 05D, à 05C quando há contracheque', () => {
		expect(anteriorDosDocumentos('CONTRACHEQUE', ambas)).toBe('renda')
		expect(anteriorDosDocumentos('EXTRATO_BANCARIO', ambas)).toBe('CONTRACHEQUE')
		expect(
			anteriorDosDocumentos(
				'EXTRATO_BANCARIO',
				j({
					tipoRenda: 'INFORMAL',
					documentosExigidos: 1,
					faltamDaRenda: [{ tipo: 'EXTRATO_BANCARIO', faltam: 1 }],
				}),
			),
		).toBe('renda')
	})
	it('o comprovante e o resumo voltam à última renda, ou à 05B sem documento de renda', () => {
		expect(anteriorDosDocumentos('comprovante', ambas)).toBe('EXTRATO_BANCARIO')
		expect(anteriorDosDocumentos('resumo', j({ faltamDaRenda: [], comprovanteEnviado: true }))).toBe(
			'CONTRACHEQUE',
		)
		expect(
			anteriorDosDocumentos('resumo', j({ tipoRenda: 'INFORMAL', documentosExigidos: 0, faltamDaRenda: [] })),
		).toBe('renda')
	})
})
