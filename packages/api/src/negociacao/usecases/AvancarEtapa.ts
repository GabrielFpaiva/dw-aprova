// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository, valorDoEmpreendimentoTravado } from '@estoque/repositories'
import type { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao, MOVIMENTO_DE_UNIDADE } from '@negociacao/enums'
import type { ApplicationErrors } from '@negociacao/errors'
import { escopoDeNegociacoes, moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { comissaoPercentualVigente, prazosVigentes } from '@regra/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AvancarEtapaInputSchema = z.object({ id: z.uuid() })
export const AvancarEtapaOutputSchema = z.object({ etapa: z.enum(EtapaNegociacao) })

/**
 * Carrega a negociação já filtrada pelo alcance de quem pediu.
 *
 * Fora do alcance responde `NEGOCIACAO_NAO_ENCONTRADA`, e não 403, pelo mesmo motivo do
 * interesse: 403 confirmaria a existência daquele id para quem não devia enxergá-lo.
 *
 * Exportada porque `ObterNegociacao` e os usecases de solicitação fazem a mesma pergunta.
 *
 * `travar` é para quem vai gravar a negociação em seguida: a leitura sai por
 * `findByIdTravada` e segura a linha até o commit. Sem transação não há o que travar, e a
 * trava é ignorada — fora de uma transação ela seria solta no instante seguinte de qualquer
 * jeito.
 */
export async function carregarNegociacaoNoAlcance(
	negociacoes: NegociacaoRepository,
	id: string,
	usuario: AuthenticatedUser,
	tx?: Transaction,
	travar = false,
): Promise<Negociacao> {
	const negociacao =
		travar && tx ? await negociacoes.findByIdTravada(id, tx) : await negociacoes.findById(id, tx)
	const escopo = escopoDeNegociacoes(usuario)

	const alcanca =
		negociacao !== null &&
		(escopo.tipo === 'TODAS' ||
			(escopo.tipo === 'DO_CORRETOR' && negociacao.corretorId.value === escopo.corretorId) ||
			(escopo.tipo === 'DO_CORRESPONDENTE' && negociacao.correspondenteId?.value === escopo.correspondenteId))

	if (!negociacao || !alcanca) {
		throw new BaseError<ApplicationErrors>('NEGOCIACAO_NAO_ENCONTRADA', { id })
	}

	return negociacao
}

/** A venda que este passo congelou, para a auditoria; nos outros passos, nada. */
function vendaNoEvento(negociacao: Negociacao, de: EtapaNegociacao) {
	const venda = negociacao.venda
	if (!venda || de === negociacao.etapa || negociacao.etapa !== EtapaNegociacao.CONTRATO_ASSINADO) return {}
	return { vgv: venda.vgv, comissaoPercentual: venda.comissaoPercentual, comissao: venda.comissao }
}

/**
 * Os papéis de `AbrirProcessoCaixa` e `RegistrarContratoAssinado`, os dois que chamam `peloFinanciamento`. A gerente
 * entra desde o "fazer no lugar" (pedido da Jhulyenne, 21/12): ela abre o processo e registra o contrato por eles.
 */
const QUEM_AVANCA_PELO_FINANCIAMENTO: readonly Papel[] = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.GERENTE]

/**
 * O passo comercial da tela 31 do Hub, e o efeito dele no estoque.
 *
 * Desde a fase 1D, o único passo comercial é a entrega (`CONTRATO_ASSINADO → IMOVEL_ENTREGUE`).
 * Entrar no financiamento é da sinalização "documentação anexada" e sair dele é do contrato
 * registrado; os dois chegam pela entrada interna `peloFinanciamento`, que só `AbrirProcessoCaixa`
 * e `RegistrarContratoAssinado` chamam.
 *
 * Não produz `CANCELADA`: cancelar é `CancelarNegociacao` (`conducao`), com motivo, com o prazo
 * de acesso da G05 e com o encerramento do processo na Caixa.
 */
@injectable()
export class AvancarEtapa extends Handler<typeof AvancarEtapaInputSchema, typeof AvancarEtapaOutputSchema> {
	readonly name = 'avancar_etapa'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = AvancarEtapaInputSchema
	readonly outputSchema = AvancarEtapaOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.avancar(input.id, ctx)
	}

	/**
	 * Entrada interna: o financiamento é a fonte do contrato; não é campo aceito no HTTP.
	 *
	 * Quem chega aqui são `AbrirProcessoCaixa` e `RegistrarContratoAssinado`, e os papéis são os
	 * deles: corretor e correspondente (decisão 9 da spec `2026-09-23-hub-sem-admin-design.md`). O
	 * administrador geral saiu na fase 1D, junto com os dois usecases. O alcance continua sendo o de
	 * `carregarNegociacaoNoAlcance`: o corretor só avança a própria carteira.
	 */
	async peloFinanciamento(
		id: string,
		destino: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO | EtapaNegociacao.CONTRATO_ASSINADO,
		ctx: ExecutionContext,
	): Promise<this['output']> {
		if (!ctx.usuario) throw new BaseError('NAO_AUTENTICADO')
		if (!QUEM_AVANCA_PELO_FINANCIAMENTO.includes(ctx.usuario.papel)) throw new BaseError('NAO_AUTORIZADO')
		return this.avancar(id, ctx, destino)
	}

	private async avancar(
		id: string,
		ctx: ExecutionContext,
		destino?: EtapaNegociacao,
	): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		return this.withTransaction(ctx, async transaction => {
			const negociacao = await carregarNegociacaoNoAlcance(this.negociacoes, id, usuario, transaction, true)

			/**
			 * O passo comercial não entra no financiamento (decisão 14 do plano da 1D). Entrar é a
			 * sinalização "documentação anexada", que chega por `peloFinanciamento`, com `destino`.
			 * Depois da carga no alcance de propósito: fora da carteira continua 404, e não 409.
			 */
			if (!destino && negociacao.etapa === EtapaNegociacao.INICIADA) {
				throw new BaseError<ApplicationErrors>('FINANCIAMENTO_SO_PELA_SINALIZACAO', {
					etapa: negociacao.etapa,
				})
			}
			if (!destino && negociacao.etapa === EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO) {
				throw new BaseError('TRANSICAO_DE_NEGOCIACAO_INVALIDA', {
					motivo: 'contrato deve ser registrado pelo financiamento',
				})
			}
			const de = negociacao.etapa
			/** Só a negociação de antes da task 93 tem unidade; a nova não mexe no estoque. */
			const carregarUnidade = async (id: string, travar = false) => {
				const unidade = travar
					? await this.unidades.findByIdTravada(id, transaction)
					: await this.unidades.findById(id, transaction)
				if (!unidade) {
					throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId: id })
				}
				return unidade
			}

			if (destino === EtapaNegociacao.CONTRATO_ASSINADO) {
				/**
				 * A venda congela aqui (task 70): o VGV é o valor agora, e a comissão, o percentual da `G05`
				 * agora, lido na mesma transação. O valor é o do empreendimento (task 93, reunião de 08/10),
				 * ou o da unidade, na negociação de antes. A linha sai travada, depois da negociação (a ordem
				 * do cancelamento): uma edição de preço em voo termina antes, e o VGV é o valor que ela gravou.
				 */
				const vgv = negociacao.unidadeId
					? (await carregarUnidade(negociacao.unidadeId.value, true)).valor
					: await this.valorDoEmpreendimento(negociacao, transaction)
				negociacao.assinarContrato({
					vgv,
					comissaoPercentual: await comissaoPercentualVigente(transaction),
					em: new Date(),
				})
			} else {
				/** O prazo de acesso da `G05` que vale agora; só pesa se este passo encerrar. */
				const { acessoAposFimDias } = await prazosVigentes(transaction)
				negociacao.avancar(acessoAposFimDias)
			}
			if (destino && negociacao.etapa !== destino) throw new BaseError('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
			await this.negociacoes.save(negociacao, transaction)

			const movimento = MOVIMENTO_DE_UNIDADE[negociacao.etapa]
			if (movimento && negociacao.unidadeId) {
				const unidade = await carregarUnidade(negociacao.unidadeId.value)

				await moverUnidade(
					this.unidades,
					unidade,
					u => (movimento === 'RESERVAR' ? u.reservar() : u.vender()),
					{ usuarioId: usuario.id, motivo: `negociação em ${negociacao.etapa}` },
					transaction,
				)
			}

			// Pelo financiamento, a transação e o `ctx` são os do usecase de financiamento: a mudança
			// de etapa fica registrada como ela mesma, e conta na execução de quem chamou.
			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { de, para: negociacao.etapa, ...vendaNoEvento(negociacao, de) },
			})

			return { etapa: negociacao.etapa }
		})
	}

	/** Sem o valor do prédio, a venda não tem VGV: o Gerente informa no cadastro do empreendimento (task 93). */
	private async valorDoEmpreendimento(negociacao: Negociacao, transaction: Transaction): Promise<string> {
		const empreendimentoId = negociacao.empreendimentoId?.value as string
		const valor = await valorDoEmpreendimentoTravado(empreendimentoId, transaction)
		if (!valor) {
			throw new BaseError<ApplicationErrors>('EMPREENDIMENTO_SEM_VALOR', { empreendimentoId })
		}
		return valor
	}
}
