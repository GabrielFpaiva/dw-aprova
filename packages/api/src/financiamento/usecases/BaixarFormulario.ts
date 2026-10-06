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
 * O formulário em branco que o correspondente liberou (marco 2 da task 03), para o corretor imprimir
 * e levar ao cliente. Quem alcança o processo alcança o formulário; fora dele, e para processo sem
 * formulário, nada que confirme que ele existe.
 *
 * Como o `BaixarPdfDaSimulacao`, sem finalidade e sem carimbo: não é documento do cliente, é o
 * papel que o banco manda assinar. O evento é do `formulario`, e não do `processo_caixa`: evento de
 * processo zera o relógio do "processo parado" (`rotina/repositories/Candidatos.ts`), e baixar o
 * formulário não é andar com o processo.
 */
@injectable()
export class BaixarFormulario extends Handler<typeof Input, typeof Output> {
	readonly name = 'baixar_formulario'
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
		const formulario = p.marcos.formulario
		if (!formulario) throw new BaseError<ApplicationErrors>('FORMULARIO_INEXISTENTE', { id: input.id })

		// Os bytes antes da auditoria, fora de transação: download que falhou não vira evento.
		let bytes: Uint8Array
		try {
			bytes = (await this.storage.baixar(formulario.chave)).bytes
		} catch (erro) {
			if (erro instanceof BaseError && (erro as BaseError<StorageErrors>).code === 'ARQUIVO_NAO_ENCONTRADO')
				throw new BaseError<ApplicationErrors>('FORMULARIO_INEXISTENTE', { id: input.id })
			throw erro
		}
		await this.withTransaction(ctx, tx =>
			this.auditar(tx, ctx, { entidade: 'formulario', entidadeId: p.id.value, clienteId, dados: {} }),
		)
		const dia = formulario.em.toISOString().slice(0, 10)
		return { bytes, nomeArquivo: `formulario-${dia}.pdf`, contentType: 'application/pdf' } as this['output']
	}
}
