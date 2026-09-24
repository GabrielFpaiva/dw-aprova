import { describe, expect, it } from 'bun:test'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { documentacaoQueFalta } from './DocumentacaoAnexada'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEGOCIACAO = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRA_NEGOCIACAO = '5c8e2a41-7d3b-4f69-8a10-2e6d9b4c1f73'
const CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const CORRESPONDENTE = '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71'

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

describe('documentacaoQueFalta', () => {
	it('sem nenhum documento, faltam identidade e comprovante de residência', () => {
		expect(documentacaoQueFalta([], NEGOCIACAO)).toEqual([
			TipoDocumento.RG_CPF,
			TipoDocumento.COMPROVANTE_RESIDENCIA,
		])
	})

	it('os dois em revisão, ou já aprovados, completam a leva', () => {
		expect(
			documentacaoQueFalta(
				[
					documento(TipoDocumento.RG_CPF, NEGOCIACAO),
					documento(TipoDocumento.COMPROVANTE_RESIDENCIA, NEGOCIACAO, 'APROVADO'),
				],
				NEGOCIACAO,
			),
		).toEqual([])
	})

	it('o documento do onboarding conta: é do mesmo cliente', () => {
		expect(
			documentacaoQueFalta(
				[documento(TipoDocumento.RG_CPF, null), documento(TipoDocumento.COMPROVANTE_RESIDENCIA, NEGOCIACAO)],
				NEGOCIACAO,
			),
		).toEqual([])
	})

	/** `ENVIANDO` ainda não chegou; `DEVOLVIDO` não ocupa a vaga — é o que `estaVivo` já diz para o checklist. */
	it('upload não confirmado e documento devolvido não contam', () => {
		expect(
			documentacaoQueFalta(
				[
					documento(TipoDocumento.RG_CPF, NEGOCIACAO, 'ENVIANDO'),
					documento(TipoDocumento.COMPROVANTE_RESIDENCIA, NEGOCIACAO, 'DEVOLVIDO'),
				],
				NEGOCIACAO,
			),
		).toEqual([TipoDocumento.RG_CPF, TipoDocumento.COMPROVANTE_RESIDENCIA])
	})

	it('documento de outra negociação do cliente não conta', () => {
		expect(
			documentacaoQueFalta(
				[
					documento(TipoDocumento.RG_CPF, OUTRA_NEGOCIACAO),
					documento(TipoDocumento.COMPROVANTE_RESIDENCIA, NEGOCIACAO),
				],
				NEGOCIACAO,
			),
		).toEqual([TipoDocumento.RG_CPF])
	})
})
