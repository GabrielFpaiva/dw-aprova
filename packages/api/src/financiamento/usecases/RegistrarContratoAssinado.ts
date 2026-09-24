import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { AvancarEtapa } from '@negociacao/usecases'
import { Papel } from '@shared/auth'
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
	 * Corretor e correspondente (decisão 9 da spec `2026-09-23-hub-sem-admin-design.md`); o
	 * administrador geral saiu na fase 1D. A pré-condição é a Caixa ter liberado: hoje o processo em
	 * `CONTRATO_EMITIDO`. Trocar por `CONFORME` e decidir se este usecase sai de `financiamento` é da
	 * task `86e3de9g5`.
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
			p.avancar(EtapaProcesso.CONTRATO_ASSINADO)
			await this.avancarEtapa.peloFinanciamento(
				p.negociacaoId.value,
				EtapaNegociacao.CONTRATO_ASSINADO,
				contexto,
			)
			await this.processos.salvar(p, tx)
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
