// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { EXIGIDOS_NO_PROCESSO, OrigemDocumento, TipoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
import { alcanca, type ContextoDoDocumento } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const IniciarAnexoInputSchema = z.object({
	negociacaoId: z.uuid(),
	tipo: z.enum(TipoDocumento),
	nomeArquivo: z.string().min(1),
	contentType: z.string().min(1),
	tamanhoBytes: z.number().int().positive(),
})
export const IniciarAnexoOutputSchema = z.object({
	documentoId: z.string(),
	uploadUrl: z.string(),
	expiresAt: z.date(),
})

/**
 * Primeiro dos dois passos do anexo — ver a nota completa em `ConfirmarAnexo.ts`.
 *
 * Insere a linha em `ENVIANDO` e devolve a URL assinada de envio; o arquivo vai direto ao
 * storage, sem passar por aqui de novo.
 */
@injectable()
export class IniciarAnexo extends Handler<typeof IniciarAnexoInputSchema, typeof IniciarAnexoOutputSchema> {
	readonly name = 'iniciar_anexo'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = IniciarAnexoInputSchema
	readonly outputSchema = IniciarAnexoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			/**
			 * Ainda não existe documento — o que existe é a negociação. É a mesma pergunta que
			 * `carregarNoAlcance` faz para um documento já existente, feita aqui direto pela
			 * negociação: não dá para carregar, pelo id, um documento que ainda não nasceu.
			 */
			const negociacao = await this.negociacoes.findById(input.negociacaoId, transaction)
			if (!negociacao) {
				throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', {
					negociacaoId: input.negociacaoId,
				})
			}

			/**
			 * `alcanca` só olha `corretorDaCarteiraId` quando não há negociação, e aqui sempre
			 * há — `Negociacao.corretorId` não é nulável. Resolvemos mesmo assim, pelo mesmo
			 * caminho de `carregarNoAlcance` (`cliente.corretorId`), para os dois nunca lerem a
			 * carteira de dois jeitos diferentes se essa regra mudar.
			 */
			const cliente = await this.clientes.findById(negociacao.clienteId.value, transaction)

			const contexto: ContextoDoDocumento = {
				clienteId: negociacao.clienteId.value,
				negociacaoEncerradaEm: negociacao.encerradaEm,
				corretorDaNegociacaoId: negociacao.corretorId.value,
				correspondenteDaNegociacaoId: negociacao.correspondenteId?.value ?? null,
				corretorDaCarteiraId: cliente?.corretorId?.value ?? null,
				// Fixo em `false` até a task da concessão construir o repositório de concessões.
				temConcessaoViva: false,
			}

			/**
			 * `DOCUMENTO_NAO_ENCONTRADO`, não 403 — mesmo raciocínio do `carregarNoAlcance` de
			 * `interesse`: responder "não autorizado" confirmaria a um corretor estranho que
			 * aquela negociação existe.
			 */
			if (!alcanca(usuario, contexto).alcanca) {
				throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', {
					negociacaoId: input.negociacaoId,
				})
			}

			if (!EXIGIDOS_NO_PROCESSO.includes(input.tipo)) {
				throw new BaseError<ApplicationErrors>('TIPO_NAO_EXIGIDO', { tipo: input.tipo })
			}

			const tentativa =
				(await this.documentos.ultimaTentativa(
					negociacao.clienteId.value,
					input.tipo,
					negociacao.id.value,
					transaction,
				)) + 1

			const documento = Documento.criar({
				clienteId: negociacao.clienteId.value,
				negociacaoId: negociacao.id.value,
				tipo: input.tipo,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: input.nomeArquivo,
				contentType: input.contentType,
				tamanhoBytes: input.tamanhoBytes,
				anexadoPor: usuario.id,
				tentativa,
			})

			/**
			 * `ultimaTentativa` acima não decide corrida: dois envios do mesmo tipo, na mesma
			 * negociação, podem ler o mesmo número antes de qualquer um gravar. Quem arbitra é
			 * o índice único parcial — a derrota vira erro de negócio, não um 500.
			 */
			try {
				await this.documentos.save(documento, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.DOCUMENTO_TIPO_VIVO_UNICO)) {
					throw new BaseError<ApplicationErrors>('DOCUMENTO_JA_ANEXADO', { tipo: input.tipo })
				}
				throw erro
			}

			const { url, expiresAt } = await this.storage.signedUploadUrl(documento.chave)

			return { documentoId: documento.id.value, uploadUrl: url, expiresAt }
		})
	}
}
