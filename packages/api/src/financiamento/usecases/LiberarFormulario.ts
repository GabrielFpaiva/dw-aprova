// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoStorage } from '@shared/storage'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { conferirFormulario } from '../objects/conferirFormulario'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcesso, carregarProcessoDoCliente } from './carregarProcesso'
import { EtapaOutput, IdInput } from './schemas'

/** `chave` é a que `IniciarFormulario` deu, com o arquivo já no storage. */
const Input = IdInput.extend({ chave: z.string() })
const Output = EtapaOutput

/**
 * Marco 2 da task 03: o correspondente libera o formulário em branco, e o corretor passa a baixá-lo
 * do Hub (`BaixarFormulario`). Daí em diante — imprimir, colher a assinatura, entregar — é fora do
 * Hub (Gabriel, 23/09). Só depois do aceite do cliente, que é o que leva à etapa de assinatura.
 *
 * Liberar de novo troca o arquivo, até o assinado chegar (`ProcessoCaixa.liberarFormulario`).
 */
@injectable()
export class LiberarFormulario extends Handler<typeof Input, typeof Output> {
	readonly name = 'liberar_formulario'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		// O alcance antes do storage: fora dele, o erro é o mesmo de processo inexistente.
		const alcancado = await carregarProcesso(this.processos, this.negociacoes, input.id, ctx, true)
		// Chamada de rede, fora da transação — a mesma nota do `RegistrarSimulacao`.
		await conferirFormulario(this.storage, alcancado.id.value, input.chave)
		return this.withTransaction(ctx, async tx => {
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				{ ...ctx, tx },
				true,
			)
			p.liberarFormulario(input.chave, ctx.usuario!.id)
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
