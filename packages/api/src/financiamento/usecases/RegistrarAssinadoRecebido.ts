// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { EtapaOutput, IdInput } from './schemas'

const Input = IdInput
const Output = EtapaOutput

/**
 * Marco 4 da task 03: o formulário assinado chegou às mãos do correspondente. **Só registro**: data
 * e quem, sem digitalização e sem anexo (perguntado em 23/09: "só registra que chegou"). É o que
 * destrava o envio à Caixa (`ProcessoCaixa.registrarEnvio`).
 */
@injectable()
export class RegistrarAssinadoRecebido extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_assinado_recebido'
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
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				{ ...ctx, tx },
				true,
			)
			p.registrarAssinadoRecebido(ctx.usuario!.id)
			await this.processos.salvar(p, tx)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId,
				dados: { etapa: p.etapa },
			})
			return { etapa: p.etapa }
		})
	}
}
