// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { PROTOCOLO_MAXIMO } from '../entities/ProcessoCaixa'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { EtapaOutput, IdInput } from './schemas'

const Input = IdInput.extend({ protocolo: z.string().trim().min(1).max(PROTOCOLO_MAXIMO) })
const Output = EtapaOutput

/**
 * Completa o protocolo do envio feito por fora (revisão da #441, decisão do Gabriel em 22/12): o avanço da gerente que
 * passa pelo envio grava a data de agora, e o protocolo é opcional. Quem tem o processo (o correspondente dele ou a
 * gerente) informa depois, uma vez; o protocolo gravado não se reescreve. Não muda a etapa.
 */
@injectable()
export class RegistrarProtocoloDoEnvio extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_protocolo_do_envio'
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
			p.registrarProtocolo(input.protocolo)
			await this.processos.salvar(p, tx)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId,
				/**
				 * Sem `etapa` (segunda revisão da #441): o protocolo não muda a etapa, e as leituras que contam pela trilha
				 * ("conformes no mês" da A07, "concluídos no mês" da C06, o "desde quando" da C02) a leriam como uma chegada.
				 */
				dados: { protocolo: input.protocolo },
			})
			return { etapa: p.etapa }
		})
	}
}
