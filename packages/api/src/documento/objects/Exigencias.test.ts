import { describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import {
	aceitaAnexo,
	documentosDeRendaNaEntrada,
	type Exigencia,
	exigencias,
	type Leva,
	levaDo,
	MAXIMO_DE_DOCUMENTOS_NA_ENTRADA,
	oQueFalta,
	rendaDaEntrada,
	segundaLevaCompleta,
} from './Exigencias'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEG = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRA = '5c8e2a41-7d3b-4f69-8a10-2e6d9b4c1f73'
const CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const CORRESPONDENTE = '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71'
const T = TipoDocumento

type Situacao = 'ENVIANDO' | 'AGUARDANDO_REVISAO' | 'APROVADO' | 'DEVOLVIDO'

function documento(
	tipo: TipoDocumento,
	negociacaoId: string | null,
	situacao: Situacao = 'AGUARDANDO_REVISAO',
) {
	const d = Documento.criar({
		clienteId: CLIENTE,
		negociacaoId,
		tipo,
		origem: negociacaoId ? OrigemDocumento.WHATSAPP : OrigemDocumento.APP,
		nomeArquivo: 'arquivo.pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 1000,
		anexadoPor: negociacaoId ? CORRETOR : null,
		tentativa: 1,
	})
	if (situacao === 'ENVIANDO') return d
	d.confirmarEnvio()
	if (situacao === 'APROVADO') d.aprovar(CORRESPONDENTE)
	if (situacao === 'DEVOLVIDO') d.devolver(CORRESPONDENTE, 'ilegível')
	return d
}

const um = (tipo: TipoDocumento): Exigencia => ({ tipo, quantidade: 1 })
const PRIMEIRA_BASE = [um(T.RG_CPF), um(T.COMPROVANTE_RESIDENCIA)]
const CONTRACHEQUES = { tipo: T.CONTRACHEQUE, quantidade: 2 }
const EXTRATO = [um(T.EXTRATO_BANCARIO)]

describe('exigencias', () => {
	const casos: [Leva, TipoRenda | null, Exigencia[]][] = [
		['PRIMEIRA', null, PRIMEIRA_BASE],
		['PRIMEIRA', TipoRenda.FORMAL, [...PRIMEIRA_BASE, CONTRACHEQUES]],
		['PRIMEIRA', TipoRenda.INFORMAL, PRIMEIRA_BASE],
		['PRIMEIRA', TipoRenda.FORMAL_E_INFORMAL, [...PRIMEIRA_BASE, CONTRACHEQUES]],
		['SEGUNDA', null, []],
		['SEGUNDA', TipoRenda.FORMAL, []],
		['SEGUNDA', TipoRenda.INFORMAL, EXTRATO],
		['SEGUNDA', TipoRenda.FORMAL_E_INFORMAL, EXTRATO],
	]
	for (const [leva, renda, esperado] of casos) {
		it(`${leva} · ${renda ?? 'sem renda'}`, () => {
			expect(exigencias(leva, renda)).toEqual(esperado)
		})
	}
})

describe('oQueFalta', () => {
	const formal = exigencias('PRIMEIRA', TipoRenda.FORMAL)
	const base = () => [documento(T.RG_CPF, NEG), documento(T.COMPROVANTE_RESIDENCIA, NEG)]

	it('um de dois contracheques: falta 1', () => {
		expect(oQueFalta(formal, [...base(), documento(T.CONTRACHEQUE, NEG)], NEG)).toEqual([
			{ tipo: T.CONTRACHEQUE, faltam: 1 },
		])
	})

	it('aprovado mais devolvido: o devolvido não ocupa a vaga, falta 1', () => {
		expect(
			oQueFalta(
				formal,
				[...base(), documento(T.CONTRACHEQUE, NEG, 'APROVADO'), documento(T.CONTRACHEQUE, NEG, 'DEVOLVIDO')],
				NEG,
			),
		).toEqual([{ tipo: T.CONTRACHEQUE, faltam: 1 }])
	})

	it('um da negociação e um do onboarding completam', () => {
		expect(
			oQueFalta(formal, [...base(), documento(T.CONTRACHEQUE, NEG), documento(T.CONTRACHEQUE, null)], NEG),
		).toEqual([])
	})

	it('de outra negociação não conta', () => {
		expect(
			oQueFalta(formal, [...base(), documento(T.CONTRACHEQUE, OUTRA), documento(T.CONTRACHEQUE, OUTRA)], NEG),
		).toEqual([{ tipo: T.CONTRACHEQUE, faltam: 2 }])
	})

	it('ENVIANDO não conta', () => {
		expect(oQueFalta(exigencias('PRIMEIRA', null), [documento(T.RG_CPF, NEG, 'ENVIANDO')], NEG)).toEqual([
			{ tipo: T.RG_CPF, faltam: 1 },
			{ tipo: T.COMPROVANTE_RESIDENCIA, faltam: 1 },
		])
	})
})

describe('levaDo', () => {
	it('cada tipo da regra tem uma leva, e os de fora não têm', () => {
		expect([T.RG_CPF, T.COMPROVANTE_RESIDENCIA, T.CONTRACHEQUE].map(levaDo)).toEqual([
			'PRIMEIRA',
			'PRIMEIRA',
			'PRIMEIRA',
		])
		expect(levaDo(T.EXTRATO_BANCARIO)).toBe('SEGUNDA')
		expect(
			[
				T.CARTEIRA_TRABALHO,
				T.IMPOSTO_RENDA,
				T.COMPROVANTE_RENDA,
				T.FGTS,
				T.CERTIDAO_NASCIMENTO,
				T.CERTIDAO_ESTADO_CIVIL,
			].map(levaDo),
		).toEqual([null, null, null, null, null, null])
	})
})

describe('aceitaAnexo', () => {
	it('aceita os tipos das levas e os opcionais; recusa imposto de renda e comprovante genérico', () => {
		const aceitos = Object.values(T).filter(aceitaAnexo)
		expect(aceitos.sort()).toEqual(
			[
				T.RG_CPF,
				T.COMPROVANTE_RESIDENCIA,
				T.CONTRACHEQUE,
				T.EXTRATO_BANCARIO,
				T.CARTEIRA_TRABALHO,
				T.FGTS,
				T.CERTIDAO_NASCIMENTO,
				T.CERTIDAO_ESTADO_CIVIL,
			].sort(),
		)
	})
})

describe('segundaLevaCompleta', () => {
	it('informal sem extrato está incompleta, mesmo com FGTS e certidões; com extrato, completa', () => {
		const opcionais = [
			documento(T.FGTS, NEG),
			documento(T.CERTIDAO_NASCIMENTO, NEG),
			documento(T.CERTIDAO_ESTADO_CIVIL, NEG),
		]
		expect(segundaLevaCompleta(TipoRenda.INFORMAL, opcionais, NEG)).toBe(false)
		expect(segundaLevaCompleta(TipoRenda.INFORMAL, [documento(T.EXTRATO_BANCARIO, NEG)], NEG)).toBe(true)
	})

	it('renda formal (ou não declarada): a segunda leva está completa sem nenhum documento', () => {
		expect(segundaLevaCompleta(TipoRenda.FORMAL, [], NEG)).toBe(true)
		expect(segundaLevaCompleta(null, [], NEG)).toBe(true)
	})
})

describe('documentos de renda na entrada do app (task 29, frente 2)', () => {
	it('formal e as duas rendas mandam 2 contracheques; informal e sem renda, nenhum', () => {
		expect(documentosDeRendaNaEntrada(TipoRenda.FORMAL)).toBe(2)
		expect(documentosDeRendaNaEntrada(TipoRenda.FORMAL_E_INFORMAL)).toBe(2)
		expect(documentosDeRendaNaEntrada(TipoRenda.INFORMAL)).toBe(0)
		expect(documentosDeRendaNaEntrada(null)).toBe(0)
	})

	it('é a quantidade de documentos de renda da primeira leva, para toda renda', () => {
		for (const renda of [null, ...Object.values(TipoRenda)]) {
			const daLeva = exigencias('PRIMEIRA', renda)
				.filter(e => e.tipo !== TipoDocumento.RG_CPF && e.tipo !== TipoDocumento.COMPROVANTE_RESIDENCIA)
				.reduce((soma, e) => soma + e.quantidade, 0)
			expect(documentosDeRendaNaEntrada(renda)).toBe(daLeva)
		}
	})

	/**
	 * O Gabriel, sobre a #297 (20/10): quando a primeira leva pedir o extrato do informal, a entrada do app também o
	 * pede. A renda da entrada é tudo da primeira leva menos o que tem passo próprio no app (a identidade pela Didit e
	 * o comprovante, na 05E): sem lista copiada, o extrato entra sozinho quando a `exigencias` o puser na leva.
	 */
	it('o extrato da primeira leva conta como renda da entrada', () => {
		const comExtrato = [
			{ tipo: TipoDocumento.RG_CPF, quantidade: 1 },
			{ tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, quantidade: 1 },
			{ tipo: TipoDocumento.CONTRACHEQUE, quantidade: 2 },
			{ tipo: TipoDocumento.EXTRATO_BANCARIO, quantidade: 1 },
		]
		expect(rendaDaEntrada(comExtrato)).toEqual([
			{ tipo: TipoDocumento.CONTRACHEQUE, quantidade: 2 },
			{ tipo: TipoDocumento.EXTRATO_BANCARIO, quantidade: 1 },
		])
	})

	it('o máximo é o da renda que mais pede', () => {
		expect(MAXIMO_DE_DOCUMENTOS_NA_ENTRADA).toBe(2)
	})
})
