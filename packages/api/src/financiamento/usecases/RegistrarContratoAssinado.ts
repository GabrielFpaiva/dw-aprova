import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { AvancarEtapa } from '@negociacao/usecases'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { EtapaProcesso } from '../enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { EtapaOutput, IdInput } from './schemas'

const Input = IdInput
const Output = EtapaOutput
@injectable()
export class RegistrarContratoAssinado extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_contrato_assinado'
	readonly auditoria = 'registra'
	/**
	 * Corretor e correspondente (decisão 9 da spec `2026-09-23-hub-sem-admin-design.md`). A
	 * pré-condição é a Caixa ter dado conformidade: o processo em `CONFORME`, que já é o fim do
	 * processo bancário. A assinatura é marco comercial: move a negociação (e reserva a unidade),
	 * não o processo.
	 */
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly avancarEtapa: AvancarEtapa,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const contexto = { ...ctx, tx }
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				contexto,
				true,
			)
			if (p.etapa !== EtapaProcesso.CONFORME)
				throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', {
					de: p.etapa,
					precisa: EtapaProcesso.CONFORME,
				})
			await this.avancarEtapa.peloFinanciamento(
				p.negociacaoId.value,
				EtapaNegociacao.CONTRATO_ASSINADO,
				contexto,
			)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId: clienteId,
				dados: { etapa: p.etapa },
			})
			return { etapa: p.etapa }
		})
	}
}
