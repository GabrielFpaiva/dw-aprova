import { PAPEL_DO_DONO } from '@conducao/papeis'
import { Unidade } from '@estoque/entities'
import { MockUnidadeRepository } from '@estoque/repositories'
import { ProcessoCaixa } from '@financiamento/entities'
import { MockProcessoCaixaRepository } from '@financiamento/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Solicitacao } from '@solicitacao/entities'
import { TipoSolicitacao } from '@solicitacao/enums'
import { MockSolicitacaoRepository } from '@solicitacao/repositories'

export const CONDUCAO = {
	CLIENTE: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731',
	CORRETOR: '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f',
	OUTRO_CORRETOR: '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b',
	CORRESPONDENTE: '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71',
	DONO: '2a6c9e14-8b3f-4d75-9e02-6c1a8f4d3b59',
	INTERESSE: '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d',
	EMPREENDIMENTO: '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20',
} as const

export const comoCorretor: ExecutionContext = {
	usuario: { id: CONDUCAO.CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR },
}
export const comoOutroCorretor: ExecutionContext = {
	usuario: { id: CONDUCAO.OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR },
}
export const comoCorrespondente: ExecutionContext = {
	usuario: { id: CONDUCAO.CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
export const comoDono: ExecutionContext = {
	usuario: { id: CONDUCAO.DONO, email: 'dono@dw.com', papel: PAPEL_DO_DONO },
}

/**
 * A negociação em `INICIADA` com a unidade presa, e uma unidade livre ao lado — o ponto de
 * partida das três ações diretas. Tudo em Mock; o evento de auditoria vai ao Postgres pela
 * transação do `Handler`, então quem usa trunca `evento_auditoria` antes.
 */
export async function montarCenario() {
	const negociacoes = new MockNegociacaoRepository()
	const unidades = new MockUnidadeRepository()
	const processos = new MockProcessoCaixaRepository(negociacoes)
	const solicitacoes = new MockSolicitacaoRepository()

	const criarUnidade = async (numero: string) => {
		const unidade = Unidade.criar({
			empreendimentoId: CONDUCAO.EMPREENDIMENTO,
			bloco: 'A',
			numero,
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		await unidades.save(unidade)
		return unidade
	}

	const atual = await criarUnidade('101')
	atual.entrarEmNegociacao()
	await unidades.save(atual)
	const nova = await criarUnidade('102')

	const negociacao = Negociacao.criar({
		clienteId: CONDUCAO.CLIENTE,
		unidadeId: atual.id.value,
		corretorId: CONDUCAO.CORRETOR,
		interesseId: CONDUCAO.INTERESSE,
		correspondenteId: CONDUCAO.CORRESPONDENTE,
	})
	await negociacoes.save(negociacao)
	const negociacaoId = negociacao.id.value

	/**
	 * Avança direto na entidade, sem `AvancarEtapa`. Em `CONTRATO_ASSINADO` reserva a unidade,
	 * como o contrato registrado faria.
	 */
	const avancarAte = async (
		etapa:
			| EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO
			| EtapaNegociacao.CONTRATO_ASSINADO
			| EtapaNegociacao.IMOVEL_ENTREGUE,
	) => {
		const n = await negociacoes.findById(negociacaoId)
		if (!n) throw new Error('negociação do cenário não encontrada')
		while (n.etapa !== etapa) n.avancar(30)
		await negociacoes.save(n)
		if (etapa === EtapaNegociacao.CONTRATO_ASSINADO) {
			const u = await unidades.findById(atual.id.value)
			if (!u) throw new Error('unidade do cenário não encontrada')
			u.reservar()
			await unidades.save(u)
		}
	}

	/** Um processo vivo na Caixa; a negociação precisa estar em financiamento. */
	const abrirProcesso = async () => {
		const processo = ProcessoCaixa.criar({ negociacaoId, abertoPor: CONDUCAO.CORRESPONDENTE })
		await processos.salvar(processo)
		return processo.id.value
	}

	/** O pedido que `AbrirSolicitacao` deixava antes da fase 1A, ainda pendente. */
	const pedidoAntigo = async () => {
		const solicitacao = Solicitacao.criar({
			negociacaoId,
			tipo: TipoSolicitacao.CANCELAMENTO,
			solicitanteId: CONDUCAO.CORRETOR,
			motivo: 'pedido de antes da fase 1A',
			unidadeNovaId: null,
		})
		await solicitacoes.save(solicitacao)
		return solicitacao.id.value
	}

	return {
		negociacoes,
		unidades,
		processos,
		solicitacoes,
		negociacaoId,
		unidadeAtual: atual.id.value,
		unidadeNova: nova.id.value,
		avancarAte,
		abrirProcesso,
		pedidoAntigo,
	}
}
