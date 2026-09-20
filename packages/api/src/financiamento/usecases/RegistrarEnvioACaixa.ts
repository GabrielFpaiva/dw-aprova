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

const Input = IdInput.extend({ protocolo: z.string().trim().min(1).max(200), enviadoEm: z.coerce.date() })
const Output = EtapaOutput
@injectable()
export class RegistrarEnvioACaixa extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_envio_a_caixa'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE] as const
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
			const contexto = { ...ctx, tx }
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				contexto,
				true,
			)
			p.registrarEnvio(input.protocolo, input.enviadoEm)
			await this.processos.salvar(p, tx)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId: clienteId,
				dados: { etapa: p.etapa, protocolo: input.protocolo },
			})
			return { etapa: p.etapa }
		})
	}
}
