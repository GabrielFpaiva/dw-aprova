import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatch } from '@shared/utils/TryCatch'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import { Solicitacao } from './Solicitacao'

const NEGOCIACAO = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'
const UNIDADE_NOVA = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const ADMIN = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

const troca = () =>
	Solicitacao.criar({
		negociacaoId: NEGOCIACAO,
		tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
		solicitanteId: CORRETOR,
		motivo: 'cliente preferiu o andar mais alto',
		unidadeNovaId: UNIDADE_NOVA,
	})

const cancelamento = () =>
	Solicitacao.criar({
		negociacaoId: NEGOCIACAO,
		tipo: TipoSolicitacao.CANCELAMENTO,
		solicitanteId: CORRETOR,
		motivo: 'cliente perdeu a renda',
		unidadeNovaId: null,
	})

describe('Solicitacao', () => {
	it('nasce PENDENTE e sem decisor', () => {
		const solicitacao = troca()

		expect(solicitacao.estado).toBe(EstadoSolicitacao.PENDENTE)
		expect(solicitacao.estaPendente).toBe(true)
		expect(solicitacao.decisorId).toBeNull()
		expect(solicitacao.decididaEm).toBeNull()
	})

	it('troca exige unidade nova, cancelamento não admite', () => {
		const semUnidade = tryCatch(() =>
			Solicitacao.criar({
				negociacaoId: NEGOCIACAO,
				tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
				solicitanteId: CORRETOR,
				motivo: 'trocar',
				unidadeNovaId: null,
			}),
		)
		expect((semUnidade.error as BaseError).code).toBe('SOLICITACAO_CORROMPIDA')

		const comUnidade = tryCatch(() =>
			Solicitacao.criar({
				negociacaoId: NEGOCIACAO,
				tipo: TipoSolicitacao.CANCELAMENTO,
				solicitanteId: CORRETOR,
				motivo: 'cancelar',
				unidadeNovaId: UNIDADE_NOVA,
			}),
		)
		expect((comUnidade.error as BaseError).code).toBe('SOLICITACAO_CORROMPIDA')
	})

	it('abrir exige motivo não vazio', () => {
		const { error } = tryCatch(() =>
			Solicitacao.criar({
				negociacaoId: NEGOCIACAO,
				tipo: TipoSolicitacao.CANCELAMENTO,
				solicitanteId: CORRETOR,
				motivo: '   ',
				unidadeNovaId: null,
			}),
		)

		expect((error as BaseError).code).toBe('MOTIVO_OBRIGATORIO')
	})

	it('aprovar registra quem decidiu e quando', () => {
		const solicitacao = troca()

		solicitacao.aprovar(ADMIN)

		expect(solicitacao.estado).toBe(EstadoSolicitacao.APROVADA)
		expect(solicitacao.decisorId?.value).toBe(ADMIN)
		expect(solicitacao.decididaEm).toBeInstanceOf(Date)
	})

	it('recusar exige motivo da decisão', () => {
		const solicitacao = troca()

		const { error } = tryCatch(() => solicitacao.recusar(ADMIN, ''))
		expect((error as BaseError).code).toBe('MOTIVO_OBRIGATORIO')

		solicitacao.recusar(ADMIN, 'a unidade nova é de outro empreendimento')
		expect(solicitacao.motivoDecisao).toBe('a unidade nova é de outro empreendimento')
	})

	it('o solicitante cancela a própria solicitação', () => {
		const solicitacao = cancelamento()

		solicitacao.cancelar(CORRETOR)

		expect(solicitacao.estado).toBe(EstadoSolicitacao.CANCELADA)
		expect(solicitacao.decisorId?.value).toBe(CORRETOR)
	})

	it('decidida não se decide de novo', () => {
		const solicitacao = troca()
		solicitacao.aprovar(ADMIN)

		const deNovo = tryCatch(() => solicitacao.recusar(ADMIN, 'mudei de ideia'))
		expect((deNovo.error as BaseError).code).toBe('SOLICITACAO_JA_DECIDIDA')

		const cancelar = tryCatch(() => solicitacao.cancelar(CORRETOR))
		expect((cancelar.error as BaseError).code).toBe('SOLICITACAO_JA_DECIDIDA')
	})

	it('restore recusa pendente com decisor e decidida sem ele', () => {
		const base = {
			id: '11111111-1111-4111-8111-111111111111',
			negociacaoId: NEGOCIACAO,
			tipo: TipoSolicitacao.CANCELAMENTO,
			solicitanteId: CORRETOR,
			motivo: 'cliente perdeu a renda',
			unidadeNovaId: null,
			motivoDecisao: null,
		}

		const pendenteComDecisor = tryCatch(() =>
			Solicitacao.restore({
				...base,
				estado: EstadoSolicitacao.PENDENTE,
				decisorId: ADMIN,
				decididaEm: new Date(),
			}),
		)
		expect((pendenteComDecisor.error as BaseError).code).toBe('SOLICITACAO_CORROMPIDA')

		const decididaSemDecisor = tryCatch(() =>
			Solicitacao.restore({
				...base,
				estado: EstadoSolicitacao.APROVADA,
				decisorId: null,
				decididaEm: null,
			}),
		)
		expect((decididaSemDecisor.error as BaseError).code).toBe('SOLICITACAO_CORROMPIDA')
	})
})
