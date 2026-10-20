// biome-ignore lint/style/useImportType: token de DI em runtime
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { limiteDeArquivoVigenteMb } from '@regra/repositories'
import { Papel } from '@shared/auth'
import { Id } from '@shared/objects'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoStorage } from '@shared/storage'
import { BYTES_POR_MB, TETO_DE_ARQUIVO_BYTES } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { chaveDoPrintDaAnalise, TIPOS_DO_PRINT } from '../entities'
import { EtapaProcesso } from '../enums'
import type { ApplicationErrors } from '../errors'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcessoDoCliente } from './carregarProcesso'
import { conferirLevas } from './conferirLevas'
import { IdInput } from './schemas'

const Input = IdInput.extend({
	contentType: z.enum(Object.keys(TIPOS_DO_PRINT) as [string, ...string[]]),
	tamanhoBytes: z.number().int().positive().max(TETO_DE_ARQUIVO_BYTES),
})
const Output = z.object({ chave: z.string(), url: z.string(), expiraEm: z.date() })

/**
 * Passo 1 do print da análise de crédito (task 96, reunião de 08/10): a URL assinada para o navegador
 * subir o print direto ao bucket de documentos, sob `analise/<processo>/`. O passo 2 é o
 * `RegistrarAnaliseDeCredito`, com a chave. Quem pede é quem registra a análise: o Gerente ou o
 * correspondente da negociação, com os documentos recebidos.
 *
 * **Não grava nada no processo**, como o `IniciarFormulario`: o print só é da análise quando ela é
 * registrada. Arquivo que sobe e nunca é registrado fica no bucket sem dono.
 */
@injectable()
export class IniciarPrintDaAnalise extends Handler<typeof Input, typeof Output> {
	readonly name = 'iniciar_print_da_analise'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE, Papel.CORRESPONDENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly storage: DocumentoStorage,
		private readonly clientes: ClienteRepository,
		private readonly documentos: DocumentoRepository,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const chave = await this.withTransaction(ctx, async tx => {
			const limiteMb = await limiteDeArquivoVigenteMb(tx)
			if (input.tamanhoBytes > limiteMb * BYTES_POR_MB)
				throw new BaseError<ApplicationErrors>(
					'ARQUIVO_ACIMA_DO_LIMITE',
					{ limiteMb, tamanhoBytes: input.tamanhoBytes },
					{ limiteMb: String(limiteMb) },
				)
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				{ ...ctx, tx },
				true,
			)
			// As mesmas travas do registro, antes de o arquivo subir: a análise ainda não foi registrada, e a
			// primeira leva está aprovada (task 105). Sem isso o print subia, a análise recusava, e cada tentativa
			// deixava outra cópia no bucket sem dono (review da task 105).
			if (p.etapa !== EtapaProcesso.DOCUMENTOS_RECEBIDOS)
				throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { etapa: p.etapa })
			await conferirLevas(
				this.clientes,
				this.documentos,
				{ clienteId, negociacaoId: p.negociacaoId.value, ate: 'PRIMEIRA' },
				tx,
			)
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId,
				dados: {},
			})
			return chaveDoPrintDaAnalise(p.id.value, new Id().value, input.contentType)
		})
		// Assinar fora da transação: é chamada de rede, e um novo pedido gera outra chave.
		const { url, expiresAt } = await this.storage.signedUploadUrl(chave)
		return { chave, url, expiraEm: expiresAt }
	}
}
