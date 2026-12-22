// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { EtapaOutput, IdInput } from './schemas'

/** O motivo, como o da troca de unidade: obrigatório, e só a auditoria o guarda. */
const Input = IdInput.extend({ motivo: z.string().trim().min(1).max(500) })
const Output = EtapaOutput

/**
 * O "Refazer simulação" da C02 (task 87, reunião de 08/10): o banco mudou as condições depois do aceite
 * (decisão 1 de 29/09). Volta o processo de `AGUARDANDO_ASSINATURA` a `SIMULACAO`, sem o aceite nem os
 * marcos (`ProcessoCaixa.refazerSimulacao`); a simulação nova entra depois pela C04, e o corretor
 * registra outro aceite. Antes, a simulação nova cadastrada nesta etapa fazia a volta sozinha, sem
 * motivo; agora ela é recusada, e o "Cadastrar nova simulação" não aparece mais depois do aceite.
 *
 * Só o correspondente: é quem fala com o banco. O corretor pede a ele.
 */
@injectable()
export class RefazerSimulacao extends Handler<typeof Input, typeof Output> {
	readonly name = 'refazer_simulacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				{ ...ctx, tx },
				true,
			)
			p.refazerSimulacao()
			await this.processos.salvar(p, tx)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId,
				dados: { etapa: p.etapa, motivo: input.motivo },
			})
			return { etapa: p.etapa }
		})
	}
}
