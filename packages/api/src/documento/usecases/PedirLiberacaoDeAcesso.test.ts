import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { MockUnidadeRepository } from '@estoque/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TipoSolicitacao } from '@solicitacao/enums'
import { MockSolicitacaoRepository } from '@solicitacao/repositories'
import { AbrirSolicitacao } from '@solicitacao/usecases'
import { PedirLiberacaoDeAcesso } from './PedirLiberacaoDeAcesso'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

const DIA = 24 * 60 * 60 * 1000

/**
 * `PedirLiberacaoDeAcesso` é `AbrirSolicitacao` com o tipo fixo — o teste cobre a tradução
 * de entrada/saída (`negociacaoId`+`motivo` → `solicitacaoId`, sem `tipo` nem
 * `unidadeNovaId` na entrada) e prova que ele delega, e não duplica, a regra de negócio: o
 * caminho feliz e um erro do `AbrirSolicitacao` de verdade chegam sem alteração.
 */
describe('PedirLiberacaoDeAcesso — o "Pedir ao admin" da B09', () => {
	let solicitacoes: MockSolicitacaoRepository
	let negociacoes: MockNegociacaoRepository
	let unidades: MockUnidadeRepository
	let pedirLiberacaoDeAcesso: PedirLiberacaoDeAcesso

	beforeEach(() => {
		solicitacoes = new MockSolicitacaoRepository()
		negociacoes = new MockNegociacaoRepository()
		unidades = new MockUnidadeRepository()
		pedirLiberacaoDeAcesso = new PedirLiberacaoDeAcesso(
			new AbrirSolicitacao(solicitacoes, negociacoes, unidades),
		)
	})

	const negociacaoEncerradaHa = async (dias: number) => {
		const negociacao = Negociacao.restore({
			id: crypto.randomUUID(),
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
			etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
			encerradaEm: new Date(Date.now() - dias * DIA),
			motivoEncerramento: null,
		})
		await negociacoes.save(negociacao)
		return negociacao.id.value
	}

	it('devolve solicitacaoId, não id — a saída é a deste usecase, não a de AbrirSolicitacao', async () => {
		const negociacaoId = await negociacaoEncerradaHa(90)

		const resultado = await pedirLiberacaoDeAcesso.execute(
			{ negociacaoId, motivo: 'preciso conferir um dado com a Caixa' },
			corretor,
		)

		expect(typeof resultado.solicitacaoId).toBe('string')
		expect(await solicitacoes.findPendenteDaNegociacao(negociacaoId)).not.toBeNull()
	})

	/**
	 * `tipo` não é campo de entrada deste usecase — é fixo dentro do `handle`. Mesmo que o
	 * chamador tente mandar outro no corpo (o `Router` monta a entrada a partir do JSON), o
	 * schema desta classe não declara o campo, e é sempre `LIBERACAO_DE_ACESSO` que chega em
	 * `AbrirSolicitacao`.
	 */
	it('ignora um `tipo` estranho no corpo — quem decide o tipo é o usecase, não o chamador', async () => {
		const negociacaoId = await negociacaoEncerradaHa(90)

		const resultado = await pedirLiberacaoDeAcesso.execute(
			{ negociacaoId, motivo: 'preciso conferir um dado', tipo: 'TROCA_DE_UNIDADE' },
			corretor,
		)

		const pendente = await solicitacoes.findPendenteDaNegociacao(negociacaoId)
		expect(pendente?.tipo).toBe(TipoSolicitacao.LIBERACAO_DE_ACESSO)
		expect(resultado.solicitacaoId).toBeDefined()
	})

	/** Delega o erro de `AbrirSolicitacao`, sem reescrever a regra aqui. */
	it('negociação ainda aberta é recusada com o mesmo erro de AbrirSolicitacao', async () => {
		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)

		const { error } = await tryCatchAsync(() =>
			pedirLiberacaoDeAcesso.execute(
				{ negociacaoId: negociacao.id.value, motivo: 'preciso conferir um dado' },
				corretor,
			),
		)

		expect((error as BaseError).code).toBe('NEGOCIACAO_NAO_ENCERRADA')
	})
})
