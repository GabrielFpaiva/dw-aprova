// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import type { StorageErrors } from '@shared/storage'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { TIPOS_DO_PRINT } from '../entities'
import type { ApplicationErrors } from '../errors'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { IdInput } from './schemas'

const Input = IdInput
const Output = z.object({
	bytes: z.instanceof(Uint8Array),
	nomeArquivo: z.string(),
	contentType: z.string(),
})

/**
 * O print que o correspondente anexou à análise de crédito (task 96), para quem acompanha o processo:
 * o corretor, o correspondente e o Gerente. Quem alcança o processo alcança o print; fora dele, e para
 * análise sem print, nada que confirme que ele existe.
 *
 * Como o `BaixarFormulario`: sem finalidade e sem carimbo, com evento. O evento é do
 * `print_da_analise`, e não do `processo_caixa`: evento de processo zera o relógio do "processo parado"
 * (`rotina/repositories/Candidatos.ts`), e baixar o print não é andar com o processo.
 */
@injectable()
export class BaixarPrintDaAnalise extends Handler<typeof Input, typeof Output> {
	readonly name = 'baixar_print_da_analise'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.GERENTE] as const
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
		const { processo: p, clienteId } = await carregarProcessoDoCliente(
			this.processos,
			this.negociacoes,
			input.id,
			ctx,
		)
		const credito = p.credito
		const print = credito?.print
		if (!credito || !print) throw new BaseError<ApplicationErrors>('PRINT_INEXISTENTE', { id: input.id })

		// Os bytes antes da auditoria, fora de transação: download que falhou não vira evento.
		let bytes: Uint8Array
		try {
			bytes = (await this.storage.baixar(print.chave)).bytes
		} catch (erro) {
			if (erro instanceof BaseError && (erro as BaseError<StorageErrors>).code === 'ARQUIVO_NAO_ENCONTRADO')
				throw new BaseError<ApplicationErrors>('PRINT_INEXISTENTE', { id: input.id })
			throw erro
		}
		await this.withTransaction(ctx, tx =>
			this.auditar(tx, ctx, { entidade: 'print_da_analise', entidadeId: p.id.value, clienteId, dados: {} }),
		)
		const dia = credito.em.toISOString().slice(0, 10)
		const extensao = TIPOS_DO_PRINT[print.contentType] ?? 'bin'
		return {
			bytes,
			nomeArquivo: `print-da-analise-${dia}.${extensao}`,
			contentType: print.contentType,
		} as this['output']
	}
}
