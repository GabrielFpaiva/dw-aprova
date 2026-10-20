import { describe, expect, it } from 'bun:test'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { documentosNoApp, pendente, planoDoEnvio, SituacaoDoDocumentoNoApp } from './DocumentosNoApp'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEGOCIACAO = '8d4f2a61-3c7e-4b95-8a02-1e6d9f3c5b84'
const REVISOR = '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71'

const doc = (
	tipo: TipoDocumento,
	origem = OrigemDocumento.WHATSAPP,
	negociacaoId: string | null = NEGOCIACAO,
	nomeArquivo = 'a.pdf',
) =>
	Documento.criar({
		clienteId: CLIENTE,
		negociacaoId,
		tipo,
		origem,
		nomeArquivo,
		contentType: 'application/pdf',
		tamanhoBytes: 10,
		anexadoPor: origem === OrigemDocumento.APP ? null : REVISOR,
		tentativa: 1,
	})

const devolvido = (tipo: TipoDocumento, negociacaoId: string | null = NEGOCIACAO) => {
	const d = doc(tipo, OrigemDocumento.WHATSAPP, negociacaoId)
	d.confirmarEnvio()
	d.devolver(REVISOR, 'ilegível')
	return d
}

const falta = (tipo: TipoDocumento) => ({
	tipo,
	situacao: SituacaoDoDocumentoNoApp.FALTA,
	documentoId: null,
	enviaPeloApp: true,
})
const FALTA_FGTS = falta(TipoDocumento.FGTS)

/**
 * Task 105: a segunda leva é a certidão do estado civil e o FGTS de quem tem carteira assinada; o extrato do
 * informal passou para a primeira, que o app não mostra vazia. Os casos de vaga única usam o FGTS.
 */
describe('documentosNoApp', () => {
	it('renda formal sem estado civil: o FGTS da segunda leva falta', () => {
		expect(
			documentosNoApp({
				renda: TipoRenda.FORMAL,
				estadoCivil: null,
				documentos: [],
				negociacaoId: NEGOCIACAO,
				abertas: new Set(),
			}),
		).toEqual([FALTA_FGTS])
	})

	it('as duas rendas também pedem o FGTS; o extrato delas é da primeira leva, que o app não mostra vazia', () => {
		expect(
			documentosNoApp({
				renda: TipoRenda.FORMAL_E_INFORMAL,
				estadoCivil: null,
				documentos: [],
				negociacaoId: NEGOCIACAO,
				abertas: new Set(),
			}),
		).toEqual([FALTA_FGTS])
	})

	it('casado com carteira assinada: a certidão de estado civil e o FGTS faltam', () => {
		expect(
			documentosNoApp({
				renda: TipoRenda.FORMAL,
				estadoCivil: EstadoCivil.CASADO,
				documentos: [],
				negociacaoId: NEGOCIACAO,
				abertas: new Set(),
			}),
		).toEqual([falta(TipoDocumento.CERTIDAO_ESTADO_CIVIL), FALTA_FGTS])
	})

	it('renda informal, ou não declarada, sem estado civil: a segunda leva é vazia, sem erro', () => {
		for (const renda of [TipoRenda.INFORMAL, null])
			expect(
				documentosNoApp({
					renda,
					estadoCivil: null,
					documentos: [],
					negociacaoId: NEGOCIACAO,
					abertas: new Set(),
				}),
			).toEqual([])
	})

	it('o FGTS enviado e confirmado fica em revisão; o aprovado, aprovado', () => {
		const extrato = doc(TipoDocumento.FGTS, OrigemDocumento.APP)
		extrato.confirmarEnvio()
		const [item] = documentosNoApp({
			renda: TipoRenda.FORMAL,
			estadoCivil: null,
			documentos: [extrato],
			negociacaoId: NEGOCIACAO,
			abertas: new Set(),
		})
		expect(item).toEqual({
			tipo: TipoDocumento.FGTS,
			situacao: SituacaoDoDocumentoNoApp.EM_REVISAO,
			documentoId: extrato.id.value,
			enviaPeloApp: true,
		})
		extrato.aprovar(REVISOR)
		expect(
			documentosNoApp({
				renda: TipoRenda.FORMAL,
				estadoCivil: null,
				documentos: [extrato],
				negociacaoId: NEGOCIACAO,
				abertas: new Set(),
			})[0]?.situacao,
		).toBe(SituacaoDoDocumentoNoApp.APROVADO)
	})

	it('o envio começado e não confirmado ainda falta (o cliente tenta de novo)', () => {
		const preso = doc(TipoDocumento.FGTS, OrigemDocumento.APP)
		expect(
			documentosNoApp({
				renda: TipoRenda.FORMAL,
				estadoCivil: null,
				documentos: [preso],
				negociacaoId: NEGOCIACAO,
				abertas: new Set(),
			}),
		).toEqual([FALTA_FGTS])
	})

	it('a devolução em aberto da primeira leva aparece; o resto da primeira leva, não', () => {
		const comprovante = devolvido(TipoDocumento.COMPROVANTE_RESIDENCIA)
		const rg = doc(TipoDocumento.RG_CPF)
		rg.confirmarEnvio()
		const itens = documentosNoApp({
			renda: TipoRenda.INFORMAL,
			estadoCivil: null,
			documentos: [comprovante, rg],
			negociacaoId: NEGOCIACAO,
			abertas: new Set([comprovante.id.value]),
		})
		expect(itens).toEqual([
			{
				tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
				situacao: SituacaoDoDocumentoNoApp.DEVOLVIDO,
				documentoId: comprovante.id.value,
				enviaPeloApp: true,
			},
		])
		expect(itens.every(pendente)).toBe(true)
	})

	it('o RG devolvido aparece, mas volta pelo corretor (ruling I8)', () => {
		const rg = devolvido(TipoDocumento.RG_CPF)
		expect(
			documentosNoApp({
				renda: TipoRenda.INFORMAL,
				estadoCivil: null,
				documentos: [rg],
				negociacaoId: NEGOCIACAO,
				abertas: new Set([rg.id.value]),
			}),
		).toEqual([
			{
				tipo: TipoDocumento.RG_CPF,
				situacao: SituacaoDoDocumentoNoApp.DEVOLVIDO,
				documentoId: rg.id.value,
				enviaPeloApp: false,
			},
		])
	})

	it('o reenvio pelo app desta negociação continua na lista, em revisão', () => {
		const anterior = devolvido(TipoDocumento.COMPROVANTE_RESIDENCIA)
		const reenvio = doc(TipoDocumento.COMPROVANTE_RESIDENCIA, OrigemDocumento.APP)
		reenvio.confirmarEnvio()
		expect(
			documentosNoApp({
				renda: TipoRenda.INFORMAL,
				estadoCivil: null,
				documentos: [reenvio, anterior],
				negociacaoId: NEGOCIACAO,
				abertas: new Set(),
			}),
		).toEqual([
			{
				tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
				situacao: SituacaoDoDocumentoNoApp.EM_REVISAO,
				documentoId: reenvio.id.value,
				enviaPeloApp: true,
			},
		])
	})

	it('os dois contracheques devolvidos são duas linhas (I1)', () => {
		const a = devolvido(TipoDocumento.CONTRACHEQUE)
		const b = devolvido(TipoDocumento.CONTRACHEQUE)
		const itens = documentosNoApp({
			renda: TipoRenda.FORMAL,
			estadoCivil: null,
			documentos: [b, a],
			negociacaoId: NEGOCIACAO,
			abertas: new Set([a.id.value, b.id.value]),
		})
		expect(itens.map(i => [i.tipo, i.situacao])).toEqual([
			[TipoDocumento.CONTRACHEQUE, SituacaoDoDocumentoNoApp.DEVOLVIDO],
			[TipoDocumento.CONTRACHEQUE, SituacaoDoDocumentoNoApp.DEVOLVIDO],
			[TipoDocumento.FGTS, SituacaoDoDocumentoNoApp.FALTA],
		])
	})
})

describe('planoDoEnvio', () => {
	const arquivo = (nomeArquivo: string) => ({ nomeArquivo, contentType: 'application/pdf', tamanhoBytes: 10 })
	const plano = (
		tipo: TipoDocumento,
		nome: string,
		documentos: readonly Documento[],
		renda: TipoRenda = TipoRenda.FORMAL,
		abertas: ReadonlySet<string> = new Set(
			documentos.filter(d => d.situacao === 'DEVOLVIDO').map(d => d.id.value),
		),
	) =>
		planoDoEnvio({
			renda,
			estadoCivil: null,
			documentos,
			negociacaoId: NEGOCIACAO,
			abertas,
			tipo,
			arquivo: arquivo(nome),
		})

	it('a vaga do FGTS vazia: cria, sem abandonar nada', () => {
		expect(plano(TipoDocumento.FGTS, 'e.pdf', [])).toEqual({ acao: 'CRIAR', abandonar: [] })
	})

	/** Task 105: o extrato do informal é da primeira leva, e a vaga vazia dela fica com o corretor. */
	it('o extrato do informal vazio não é do app: TIPO_NAO_EXIGIDO', () => {
		expect(plano(TipoDocumento.EXTRATO_BANCARIO, 'e.pdf', [], TipoRenda.INFORMAL)).toEqual({
			recusa: 'TIPO_NAO_EXIGIDO',
		})
	})

	it('o mesmo arquivo do envio do app em curso: retoma', () => {
		const preso = doc(TipoDocumento.FGTS, OrigemDocumento.APP, NEGOCIACAO, 'e.pdf')
		expect(plano(TipoDocumento.FGTS, 'e.pdf', [preso])).toEqual({
			acao: 'RETOMAR',
			documento: preso,
		})
	})

	it('outro arquivo com a vaga única presa pelo app: abandona a presa e cria', () => {
		const preso = doc(TipoDocumento.FGTS, OrigemDocumento.APP, NEGOCIACAO, 'e.pdf')
		expect(plano(TipoDocumento.FGTS, 'outro.pdf', [preso])).toEqual({
			acao: 'CRIAR',
			abandonar: [preso],
		})
	})

	it('o envio preso do corretor na vaga única não é do app abandonar: DOCUMENTO_JA_ANEXADO (R7)', () => {
		const doCorretor = doc(TipoDocumento.FGTS, OrigemDocumento.WHATSAPP)
		expect(plano(TipoDocumento.FGTS, 'e.pdf', [doCorretor])).toEqual({
			recusa: 'DOCUMENTO_JA_ANEXADO',
		})
	})

	it('tipo que a leva não pede, ou a vaga já preenchida: TIPO_NAO_EXIGIDO', () => {
		expect(plano(TipoDocumento.FGTS, 'e.pdf', [], TipoRenda.INFORMAL)).toEqual({
			recusa: 'TIPO_NAO_EXIGIDO',
		})
		// a vaga vazia da primeira leva é da entrada (29) e do corretor, não do app
		expect(plano(TipoDocumento.COMPROVANTE_RESIDENCIA, 'c.pdf', [])).toEqual({ recusa: 'TIPO_NAO_EXIGIDO' })
		const enviado = doc(TipoDocumento.FGTS, OrigemDocumento.APP)
		enviado.confirmarEnvio()
		expect(plano(TipoDocumento.FGTS, 'e2.pdf', [enviado])).toEqual({
			recusa: 'TIPO_NAO_EXIGIDO',
		})
	})

	it('o RG devolvido não se reenvia pelo app: ENVIO_PELO_CORRETOR (ruling I8)', () => {
		expect(plano(TipoDocumento.RG_CPF, 'rg.pdf', [devolvido(TipoDocumento.RG_CPF)])).toEqual({
			recusa: 'ENVIO_PELO_CORRETOR',
		})
	})

	describe('o contracheque tem duas vagas (I1)', () => {
		it('com as duas devolvidas, o segundo arquivo não abandona o primeiro em curso', () => {
			const a = devolvido(TipoDocumento.CONTRACHEQUE)
			const b = devolvido(TipoDocumento.CONTRACHEQUE)
			const primeiro = doc(TipoDocumento.CONTRACHEQUE, OrigemDocumento.APP, NEGOCIACAO, 'um.pdf')
			const abertas = new Set([a.id.value, b.id.value])
			expect(plano(TipoDocumento.CONTRACHEQUE, 'um.pdf', [b, a], TipoRenda.FORMAL, abertas)).toEqual({
				acao: 'CRIAR',
				abandonar: [],
			})
			expect(
				plano(TipoDocumento.CONTRACHEQUE, 'dois.pdf', [primeiro, b, a], TipoRenda.FORMAL, abertas),
			).toEqual({
				acao: 'CRIAR',
				abandonar: [],
			})
		})

		it('com as duas em curso pelo app, um terceiro arquivo abandona só o mais antigo', () => {
			const a = devolvido(TipoDocumento.CONTRACHEQUE)
			const b = devolvido(TipoDocumento.CONTRACHEQUE)
			const primeiro = doc(TipoDocumento.CONTRACHEQUE, OrigemDocumento.APP, NEGOCIACAO, 'um.pdf')
			const segundo = doc(TipoDocumento.CONTRACHEQUE, OrigemDocumento.APP, NEGOCIACAO, 'dois.pdf')
			const abertas = new Set([a.id.value, b.id.value])
			// o repositório lista do mais novo para o mais antigo
			const docs = [segundo, primeiro, b, a]
			expect(plano(TipoDocumento.CONTRACHEQUE, 'dois.pdf', docs, TipoRenda.FORMAL, abertas)).toEqual({
				acao: 'RETOMAR',
				documento: segundo,
			})
			expect(plano(TipoDocumento.CONTRACHEQUE, 'tres.pdf', docs, TipoRenda.FORMAL, abertas)).toEqual({
				acao: 'CRIAR',
				abandonar: [primeiro],
			})
		})

		it('o envio do corretor numa vaga não recusa o do app na outra (R7 só com as vagas cheias)', () => {
			const a = devolvido(TipoDocumento.CONTRACHEQUE)
			const b = devolvido(TipoDocumento.CONTRACHEQUE)
			const doCorretor = doc(TipoDocumento.CONTRACHEQUE, OrigemDocumento.WHATSAPP, NEGOCIACAO, 'x.pdf')
			expect(
				plano(
					TipoDocumento.CONTRACHEQUE,
					'um.pdf',
					[doCorretor, b, a],
					TipoRenda.FORMAL,
					new Set([a.id.value, b.id.value]),
				),
			).toEqual({ acao: 'CRIAR', abandonar: [] })
		})

		it('uma vaga com o envio do corretor e a outra com o do app: o app só troca o seu', () => {
			const a = devolvido(TipoDocumento.CONTRACHEQUE)
			const b = devolvido(TipoDocumento.CONTRACHEQUE)
			const doCorretor = doc(TipoDocumento.CONTRACHEQUE, OrigemDocumento.WHATSAPP, NEGOCIACAO, 'x.pdf')
			const doApp = doc(TipoDocumento.CONTRACHEQUE, OrigemDocumento.APP, NEGOCIACAO, 'um.pdf')
			expect(
				plano(
					TipoDocumento.CONTRACHEQUE,
					'dois.pdf',
					[doApp, doCorretor, b, a],
					TipoRenda.FORMAL,
					new Set([a.id.value, b.id.value]),
				),
			).toEqual({ acao: 'CRIAR', abandonar: [doApp] })
		})
	})

	it('o envio do app de uma negociação anterior não é retomado nem conta', () => {
		const deOutra = doc(
			TipoDocumento.FGTS,
			OrigemDocumento.APP,
			'1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b',
			'e.pdf',
		)
		expect(plano(TipoDocumento.FGTS, 'e.pdf', [deOutra])).toEqual({
			acao: 'CRIAR',
			abandonar: [],
		})
	})
})
