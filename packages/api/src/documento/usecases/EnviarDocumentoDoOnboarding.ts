import { Documento } from '@documento/entities'
import { exigidosNoOnboarding, OrigemDocumento, type TipoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import type { TipoRenda } from '@jornada/enums'
import type { ApplicationErrors as JornadaApplicationErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EnviarDocumentoDoOnboardingInputSchema = z.object({
	nomeArquivo: z.string().min(1),
	contentType: z.string().min(1),
	tamanhoBytes: z.number().int().positive(),
})
export const EnviarDocumentoDoOnboardingOutputSchema = z.object({
	documentoId: z.string(),
	uploadUrl: z.string(),
	expiresAt: z.date(),
	documentosEnviados: z.number(),
})

/**
 * O upload de documento de renda do onboarding do app — antes de existir negociação.
 *
 * Espelha `RegistrarInteresse`, não `IniciarAnexo`: o cliente aqui ainda não tem conta, só o
 * token curto que `IdentificarCliente` emitiu — sem `papel`, então `publico = true` e a
 * identidade sai de `ctx.clienteId`, nunca do corpo. Aceitar o id no corpo deixaria qualquer
 * cliente autenticado enviar documento no nome de outro.
 *
 * O tipo também não vem do cliente: é derivado do `tipoRenda` que a `Jornada` já escolheu,
 * por `exigidosNoOnboarding`. `TIPO_RENDA_NAO_ESCOLHIDO` é a própria entidade quem lança, em
 * `registrarDocumentoDeRenda()` — não reimplementamos a checagem aqui.
 *
 * `negociacaoId` é sempre nulo: é o achado que motiva esta task. `Jornada.registrarDocumentoDeRenda()`
 * já existia, incrementava o contador e validava a renda, e nenhum usecase o chamava —
 * `documentosEnviados` sempre respondeu zero. Este é o primeiro caminho de escrita que
 * também é o primeiro a criar documento sem negociação: é por isso que o índice único
 * parcial `documento_tipo_vivo_unico` carrega `negociacao_id is not null` — o onboarding
 * pede quatro documentos do mesmo tipo, e a unicidade não pode valer aqui.
 */
@injectable()
export class EnviarDocumentoDoOnboarding extends Handler<
	typeof EnviarDocumentoDoOnboardingInputSchema,
	typeof EnviarDocumentoDoOnboardingOutputSchema
> {
	readonly name = 'enviar_documento_do_onboarding'
	override readonly publico = true
	readonly inputSchema = EnviarDocumentoDoOnboardingInputSchema
	readonly outputSchema = EnviarDocumentoDoOnboardingOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly jornadas: JornadaRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		}

		const { documento, documentosEnviados } = await this.withTransaction(ctx, async transaction => {
			const clienteId = ctx.clienteId as string

			const jornada = await this.jornadas.findByClienteId(clienteId, transaction)
			if (!jornada) {
				throw new BaseError<JornadaApplicationErrors>('JORNADA_NAO_ENCONTRADA')
			}

			/**
			 * A própria entidade valida a renda escolhida, transiciona e incrementa o contador —
			 * `TIPO_RENDA_NAO_ESCOLHIDO` sobe dela se `tipoRenda` ainda for nulo. Mutação em
			 * memória: só vira persistência lá embaixo, em `this.jornadas.save`.
			 */
			jornada.registrarDocumentoDeRenda()

			/**
			 * `registrarDocumentoDeRenda()` não lançou: `tipoRenda` está garantidamente escolhido.
			 * O cast só descreve para o TypeScript o que a entidade já garantiu — não reimplementa
			 * a checagem.
			 */
			const tipoRenda = jornada.tipoRenda as TipoRenda
			/** Sempre um elemento só — ver `exigidosNoOnboarding`. */
			const tipo = exigidosNoOnboarding(tipoRenda)[0] as TipoDocumento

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

			/**
			 * Nesta ordem, de propósito: se `save` do documento falhar, a função lança antes de
			 * `this.jornadas.save` ser chamado — o contador em memória já subiu, mas nunca é
			 * persistido. Documento e contador sobem juntos ou não sobem.
			 */
			await this.documentos.save(documento, transaction)
			await this.jornadas.save(jornada, transaction)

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
