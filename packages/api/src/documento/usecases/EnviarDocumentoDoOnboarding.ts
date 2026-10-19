// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import type {
	ApplicationErrors as JornadaApplicationErrors,
	DomainErrors as JornadaDomainErrors,
} from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { ArquivoDocumentoSchema } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { exigirDentroDoLimite } from './exigirDentroDoLimite'

export const EnviarDocumentoDoOnboardingInputSchema = ArquivoDocumentoSchema
export const EnviarDocumentoDoOnboardingOutputSchema = z.object({
	documentoId: z.string(),
	uploadUrl: z.string(),
	expiresAt: z.date(),
	documentosEnviados: z.number(),
})

/** Cria uma intenção de upload; só a confirmação autenticada alimenta a jornada. */
@injectable()
export class EnviarDocumentoDoOnboarding extends Handler<
	typeof EnviarDocumentoDoOnboardingInputSchema,
	typeof EnviarDocumentoDoOnboardingOutputSchema
> {
	readonly name = 'enviar_documento_do_onboarding'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = EnviarDocumentoDoOnboardingInputSchema
	readonly outputSchema = EnviarDocumentoDoOnboardingOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly jornadas: JornadaRepository,
		private readonly storage: DocumentoStorage,
		private readonly clientes: ClienteRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		}

		const { documento, documentosEnviados } = await this.withTransaction(ctx, async transaction => {
			await exigirDentroDoLimite(input.tamanhoBytes, transaction)
			const clienteId = ctx.clienteId as string

			const jornada = await this.jornadas.findByClienteId(clienteId, transaction)
			if (!jornada) {
				throw new BaseError<JornadaApplicationErrors>('JORNADA_NAO_ENCONTRADA')
			}

			/** A renda é do cliente (spec 2026-09-28); a jornada só sabe do passo. */
			const renda = (await this.clientes.findById(clienteId, transaction))?.renda?.tipo
			if (!renda) {
				throw new BaseError<JornadaDomainErrors>('TIPO_RENDA_NAO_ESCOLHIDO')
			}
			jornada.validarEnvioDeDocumentoDeRenda()

			// a entrada pede só contracheques, e o informal nenhum (task 29, frente 2): o extrato dele é da
			// primeira leva (task 105), mas chega pelo corretor
			if (jornada.documentosExigidos(renda) === 0)
				throw new BaseError<ApplicationErrors>('TIPO_NAO_EXIGIDO', { tipo: TipoDocumento.EXTRATO_BANCARIO })
			const tipo = TipoDocumento.CONTRACHEQUE

			const tentativa = (await this.documentos.ultimaTentativa(clienteId, tipo, null, transaction)) + 1

			const documento = Documento.criar({
				clienteId,
				negociacaoId: null,
				tipo,
				origem: OrigemDocumento.APP,
				nomeArquivo: input.nomeArquivo,
				contentType: input.contentType,
				tamanhoBytes: input.tamanhoBytes,
				anexadoPor: null,
				tentativa,
			})

			await this.documentos.save(documento, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'documento',
				entidadeId: documento.id.value,
				clienteId: clienteId,
				dados: { tipo: documento.tipo, situacao: documento.situacao },
			})

			return { documento, documentosEnviados: jornada.documentosEnviados }
		})

		/**
		 * Fora da transação, de propósito — mesmo raciocínio de `IniciarAnexo`: assinar a URL é
		 * uma chamada HTTP ao Supabase Storage, e prenderia uma conexão do Postgres pela duração
		 * de uma rede externa. Se a assinatura falhar depois do commit, a linha fica em
		 * `ENVIANDO`, o mesmo estado de um upload abandonado no navegador.
		 */
		const { url, expiresAt } = await this.storage.signedUploadUrl(documento.chave)

		return { documentoId: documento.id.value, uploadUrl: url, expiresAt, documentosEnviados }
	}
}
