import { describe, expect, it } from 'bun:test'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import {
	aceitaAnexo,
	documentosDeRendaNaEntrada,
	type Exigencia,
	ehOpcional,
	exigencias,
	levaDo,
	MAXIMO_DE_DOCUMENTOS_NA_ENTRADA,
	oQueFalta,
	oQueFaltaAprovar,
	rendaDaEntrada,
	segundaLevaCompleta,
	soDaSegundaLeva,
	tiposQueFaltam,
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
const EXTRATO = um(T.EXTRATO_BANCARIO)
const ESTADOS_CIVIS = [null, ...Object.values(EstadoCivil)]
const perfil = (renda: TipoRenda | null, estadoCivil: EstadoCivil | null = null) => ({ renda, estadoCivil })

/** Task 105 (19/10): a primeira leva pede o extrato de quem tem renda informal; o estado civil não muda nada nela. */
describe('exigencias · primeira leva', () => {
	const casos: [TipoRenda | null, Exigencia[]][] = [
		[null, PRIMEIRA_BASE],
		[TipoRenda.FORMAL, [...PRIMEIRA_BASE, CONTRACHEQUES]],
		[TipoRenda.INFORMAL, [...PRIMEIRA_BASE, EXTRATO]],
		[TipoRenda.FORMAL_E_INFORMAL, [...PRIMEIRA_BASE, CONTRACHEQUES, EXTRATO]],
	]
	for (const [renda, esperado] of casos) {
		it(`${renda ?? 'sem renda'}, com qualquer estado civil`, () => {
			for (const estadoCivil of ESTADOS_CIVIS)
				expect(exigencias('PRIMEIRA', perfil(renda, estadoCivil))).toEqual(esperado)
		})
	}
})

/**
 * Task 105: a segunda leva pede a certidão do estado civil e, de quem tem carteira assinada, o FGTS. A união
 * estável pede a de nascimento (o estado civil legal segue solteiro); sem estado civil, nenhuma certidão.
 */
describe('exigencias · segunda leva', () => {
	const certidoes: [EstadoCivil | null, Exigencia[]][] = [
		[null, []],
		[EstadoCivil.SOLTEIRO, [um(T.CERTIDAO_NASCIMENTO)]],
		[EstadoCivil.UNIAO_ESTAVEL, [um(T.CERTIDAO_NASCIMENTO)]],
		[EstadoCivil.CASADO, [um(T.CERTIDAO_ESTADO_CIVIL)]],
		[EstadoCivil.DIVORCIADO, [um(T.CERTIDAO_ESTADO_CIVIL)]],
		[EstadoCivil.VIUVO, [um(T.CERTIDAO_ESTADO_CIVIL)]],
	]
	const fgts: [TipoRenda | null, Exigencia[]][] = [
		[null, []],
		[TipoRenda.FORMAL, [um(T.FGTS)]],
		[TipoRenda.INFORMAL, []],
		[TipoRenda.FORMAL_E_INFORMAL, [um(T.FGTS)]],
	]
	for (const [estadoCivil, certidao] of certidoes) {
		for (const [renda, doFgts] of fgts) {
			it(`${estadoCivil ?? 'sem estado civil'} · ${renda ?? 'sem renda'}`, () => {
				expect(exigencias('SEGUNDA', perfil(renda, estadoCivil))).toEqual([...certidao, ...doFgts])
			})
		}
	}
})

describe('oQueFalta', () => {
	const formal = exigencias('PRIMEIRA', perfil(TipoRenda.FORMAL))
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
		expect(
			oQueFalta(exigencias('PRIMEIRA', perfil(null)), [documento(T.RG_CPF, NEG, 'ENVIANDO')], NEG),
		).toEqual([
			{ tipo: T.RG_CPF, faltam: 1 },
			{ tipo: T.COMPROVANTE_RESIDENCIA, faltam: 1 },
		])
	})

	it('a certidão de nascimento do casado não ocupa a vaga da certidão de estado civil', () => {
		const segunda = exigencias('SEGUNDA', perfil(TipoRenda.INFORMAL, EstadoCivil.CASADO))
		expect(oQueFalta(segunda, [documento(T.CERTIDAO_NASCIMENTO, NEG)], NEG)).toEqual([
			{ tipo: T.CERTIDAO_ESTADO_CIVIL, faltam: 1 },
		])
	})
})

/** Task 105: o correspondente aprova todos os documentos da leva antes de o processo andar. */
describe('oQueFaltaAprovar', () => {
	const formal = exigencias('PRIMEIRA', perfil(TipoRenda.FORMAL))
	const base = () => [
		documento(T.RG_CPF, NEG, 'APROVADO'),
		documento(T.COMPROVANTE_RESIDENCIA, NEG, 'APROVADO'),
	]

	it('dois contracheques, um aprovado e outro em revisão: falta aprovar 1', () => {
		expect(
			oQueFaltaAprovar(
				formal,
				[...base(), documento(T.CONTRACHEQUE, NEG, 'APROVADO'), documento(T.CONTRACHEQUE, NEG)],
				NEG,
			),
		).toEqual([{ tipo: T.CONTRACHEQUE, faltam: 1 }])
	})

	it('tudo aprovado: nada falta', () => {
		const contracheques = [
			documento(T.CONTRACHEQUE, NEG, 'APROVADO'),
			documento(T.CONTRACHEQUE, NEG, 'APROVADO'),
		]
		expect(oQueFaltaAprovar(formal, [...base(), ...contracheques], NEG)).toEqual([])
	})

	it('o aprovado do onboarding conta; o de outra negociação, não', () => {
		const contracheques = [
			documento(T.CONTRACHEQUE, null, 'APROVADO'),
			documento(T.CONTRACHEQUE, OUTRA, 'APROVADO'),
		]
		expect(oQueFaltaAprovar(formal, [...base(), ...contracheques], NEG)).toEqual([
			{ tipo: T.CONTRACHEQUE, faltam: 1 },
		])
	})
})

describe('levaDo', () => {
	it('cada tipo da regra tem uma leva, e os de fora não têm', () => {
		expect([T.RG_CPF, T.COMPROVANTE_RESIDENCIA, T.CONTRACHEQUE, T.EXTRATO_BANCARIO].map(levaDo)).toEqual([
			'PRIMEIRA',
			'PRIMEIRA',
			'PRIMEIRA',
			'PRIMEIRA',
		])
		expect([T.FGTS, T.CERTIDAO_NASCIMENTO, T.CERTIDAO_ESTADO_CIVIL].map(levaDo)).toEqual([
			'SEGUNDA',
			'SEGUNDA',
			'SEGUNDA',
		])
		expect([T.CARTEIRA_TRABALHO, T.IMPOSTO_RENDA, T.COMPROVANTE_RENDA, T.PERSONALIZADO].map(levaDo)).toEqual([
			null,
			null,
			null,
			null,
		])
	})

	it('opcional (aparece, não conta) fica só a carteira de trabalho', () => {
		expect(Object.values(T).filter(ehOpcional)).toEqual([T.CARTEIRA_TRABALHO])
	})
})

describe('soDaSegundaLeva (review do Codex na #297)', () => {
	it('tudo da segunda leva: sim', () => {
		expect(soDaSegundaLeva([T.CERTIDAO_NASCIMENTO, T.FGTS])).toBe(true)
	})

	it('algo da primeira leva, a renda ou o estado civil no meio: não', () => {
		expect(soDaSegundaLeva([T.EXTRATO_BANCARIO, T.CERTIDAO_NASCIMENTO])).toBe(false)
		expect(soDaSegundaLeva(['ESTADO_CIVIL', T.FGTS])).toBe(false)
		expect(soDaSegundaLeva(['RENDA'])).toBe(false)
	})

	it('nada faltando: não', () => {
		expect(soDaSegundaLeva([])).toBe(false)
	})
})

describe('aceitaAnexo', () => {
	it('aceita os tipos das levas e a carteira de trabalho; recusa imposto de renda e comprovante genérico', () => {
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
	it('solteiro com carteira assinada: incompleta sem nada; completa com a certidão de nascimento e o FGTS', () => {
		const solteiro = perfil(TipoRenda.FORMAL, EstadoCivil.SOLTEIRO)
		expect(segundaLevaCompleta(solteiro, [], NEG)).toBe(false)
		expect(
			segundaLevaCompleta(solteiro, [documento(T.CERTIDAO_NASCIMENTO, NEG), documento(T.FGTS, NEG)], NEG),
		).toBe(true)
	})

	it('casado informal: completa só com a certidão de estado civil', () => {
		const casado = perfil(TipoRenda.INFORMAL, EstadoCivil.CASADO)
		expect(segundaLevaCompleta(casado, [documento(T.CERTIDAO_NASCIMENTO, NEG)], NEG)).toBe(false)
		expect(segundaLevaCompleta(casado, [documento(T.CERTIDAO_ESTADO_CIVIL, NEG)], NEG)).toBe(true)
	})

	it('informal sem estado civil: nada pedido (quem chama recusa pelo estado civil)', () => {
		expect(segundaLevaCompleta(perfil(TipoRenda.INFORMAL), [], NEG)).toBe(true)
	})
})

describe('documentos de renda na entrada do app (task 29, frente 2)', () => {
	/** Task 105: o extrato do informal é da primeira leva, e a entrada do app o pede junto (`rendaDaEntrada`). */
	it('formal manda 2 contracheques; informal, o extrato; as duas, os três; sem renda, nenhum', () => {
		expect(documentosDeRendaNaEntrada(TipoRenda.FORMAL)).toBe(2)
		expect(documentosDeRendaNaEntrada(TipoRenda.INFORMAL)).toBe(1)
		expect(documentosDeRendaNaEntrada(TipoRenda.FORMAL_E_INFORMAL)).toBe(3)
		expect(documentosDeRendaNaEntrada(null)).toBe(0)
	})

	it('é a quantidade de documentos de renda da primeira leva, para toda renda', () => {
		for (const renda of [null, ...Object.values(TipoRenda)]) {
			const daLeva = exigencias('PRIMEIRA', perfil(renda))
				.filter(e => e.tipo !== TipoDocumento.RG_CPF && e.tipo !== TipoDocumento.COMPROVANTE_RESIDENCIA)
				.reduce((soma, e) => soma + e.quantidade, 0)
			expect(documentosDeRendaNaEntrada(renda)).toBe(daLeva)
		}
	})

	/**
	 * O Gabriel, sobre a #297 (20/10): quando a primeira leva pedir o extrato do informal, a entrada do app também o
	 * pede. A renda da entrada é tudo da primeira leva menos o que tem passo próprio no app (a identidade no celular e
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

	it('o máximo é o da renda que mais pede: as duas rendas, 3', () => {
		expect(MAXIMO_DE_DOCUMENTOS_NA_ENTRADA).toBe(3)
	})
})

describe('tiposQueFaltam', () => {
	const PRIMEIRA_FORMAL = new Map<string, number>([
		[T.RG_CPF, 1],
		[T.COMPROVANTE_RESIDENCIA, 1],
		[T.CONTRACHEQUE, 2],
	])

	it('sem renda declarada, RENDA vem primeiro', () => {
		expect(tiposQueFaltam(perfil(null), new Map(), false)).toEqual([
			'RENDA',
			T.RG_CPF,
			T.COMPROVANTE_RESIDENCIA,
		])
	})

	it('a primeira leva incompleta: um contracheque de dois ainda falta, e conta uma vez', () => {
		const chegados = new Map<string, number>([
			[T.RG_CPF, 1],
			[T.CONTRACHEQUE, 1],
		])
		expect(tiposQueFaltam(perfil(TipoRenda.FORMAL), chegados, false)).toEqual([
			T.COMPROVANTE_RESIDENCIA,
			T.CONTRACHEQUE,
		])
	})

	it('a segunda leva só conta na assinatura, com ESTADO_CIVIL antes quando não foi declarado', () => {
		const solteiro = perfil(TipoRenda.FORMAL, EstadoCivil.SOLTEIRO)
		expect(tiposQueFaltam(solteiro, PRIMEIRA_FORMAL, false)).toEqual([])
		expect(tiposQueFaltam(solteiro, PRIMEIRA_FORMAL, true)).toEqual([T.CERTIDAO_NASCIMENTO, T.FGTS])
		expect(tiposQueFaltam(perfil(TipoRenda.FORMAL), PRIMEIRA_FORMAL, true)).toEqual(['ESTADO_CIVIL', T.FGTS])
	})
})
