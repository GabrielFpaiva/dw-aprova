// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Documento, DocumentoPersonalizado } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoPersonalizadoRepository, DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { ArquivoDocumentoSchema } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { exigirDentroDoLimite } from './exigirDentroDoLimite'
import { DescricaoDaVagaSchema, NomeDaVagaSchema, negociacaoParaVaga } from './vagaPersonalizada'

/**
 * Ou a vaga que já existe (o pedido que alguém abriu, ou o personalizado devolvido para correção), ou o
 * nome e a descrição de uma vaga nova, aberta junto com o anexo. Os dois juntos, ou nenhum, é 400.
 */
export const IniciarAnexoPersonalizadoInputSchema = ArquivoDocumentoSchema.extend({
	negociacaoId: z.uuid(),
	personalizadoId: z.uuid().optional(),
	nome: NomeDaVagaSchema.optional(),
	descricao: DescricaoDaVagaSchema.optional(),
}).refine(
	input =>
		input.personalizadoId !== undefined
			? input.nome === undefined && input.descricao === undefined
			: input.nome !== undefined && input.descricao !== undefined,
	{ message: 'informe a vaga (personalizadoId) ou o nome e a descrição de uma vaga nova' },
)
export const IniciarAnexoPersonalizadoOutputSchema = z.object({
	documentoId: z.string(),
	personalizadoId: z.string(),
	uploadUrl: z.string(),
	expiresAt: z.date(),
})

/**
 * O primeiro passo do anexo de um documento personalizado (task 89). O segundo é o `ConfirmarAnexo` de
 * sempre, e a revisão, a correção e o download são os dos outros documentos.
 *
 * Mora fora do `IniciarAnexo` porque a regra de vaga é outra: lá, uma por tipo (o contracheque, duas);
 * aqui, uma por vaga, e uma negociação tem quantas vagas quiser. O resto é o mesmo: o envio do mesmo
 * arquivo retoma, o envio preso de outro arquivo é abandonado, e o vivo recusa um segundo.
 *
 * Anexa o corretor, o Gerente e também o correspondente (decisão de 08/10: "o correspondente ou o
 * corretor pode pedir ou anexar"). Só na negociação viva (`negociacaoParaVaga`).
 */
@injectable()
export class IniciarAnexoPersonalizado extends Handler<
	typeof IniciarAnexoPersonalizadoInputSchema,
	typeof IniciarAnexoPersonalizadoOutputSchema
> {
	readonly name = 'iniciar_anexo_personalizado'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = IniciarAnexoPersonalizadoInputSchema
	readonly outputSchema = IniciarAnexoPersonalizadoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly vagas: DocumentoPersonalizadoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		const documento = await this.withTransaction(ctx, async transaction => {
			await exigirDentroDoLimite(input.tamanhoBytes, transaction)
			const negociacao = await negociacaoParaVaga(
				this.negociacoes,
				this.clientes,
				input.negociacaoId,
				usuario,
				transaction,
			)

			let vaga: DocumentoPersonalizado | null
			const vagaNova = input.personalizadoId === undefined
			if (input.personalizadoId !== undefined) {
				vaga = await this.vagas.findById(input.personalizadoId, transaction)
				if (!vaga || vaga.negociacaoId.value !== negociacao.id.value) {
					throw new BaseError<ApplicationErrors>('DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO', {
						personalizadoId: input.personalizadoId,
					})
				}
			} else {
				vaga = DocumentoPersonalizado.criar({
					clienteId: negociacao.clienteId.value,
					negociacaoId: negociacao.id.value,
					nome: input.nome as string,
					descricao: input.descricao as string,
					criadoPor: usuario.id,
				})
				await this.vagas.insert(vaga, transaction)
			}

			const existente = await this.documentos.findVivoDaVaga(vaga.id.value, transaction)
			const mesmoArquivo =
				existente?.situacao === SituacaoDocumento.ENVIANDO &&
				existente.nomeArquivo === input.nomeArquivo &&
				existente.contentType === input.contentType &&
				existente.tamanhoBytes === input.tamanhoBytes
			if (existente && mesmoArquivo) {
				await this.auditar(transaction, ctx, {
					entidade: 'documento',
					entidadeId: existente.id.value,
					clienteId: existente.clienteId.value,
					dados: { situacao: existente.situacao, retomada: true, vagaNova },
				})
				return existente
			}
			if (existente?.situacao === SituacaoDocumento.ENVIANDO) {
				// o envio preso de outro arquivo não prende a vaga, como no anexo comum (review do Codex na #103)
				existente.abandonar()
				await this.documentos.save(existente, transaction)
				// e deixa o abandono na trilha, como o `IniciarAnexo`: a B09 conta o "Envio não concluído" dele
				await this.auditar(transaction, ctx, {
					entidade: 'documento',
					entidadeId: existente.id.value,
					clienteId: existente.clienteId.value,
					dados: { situacao: existente.situacao, retomada: false, vagaNova },
				})
			} else if (existente) {
				throw new BaseError<ApplicationErrors>('DOCUMENTO_JA_ANEXADO', {
					tipo: TipoDocumento.PERSONALIZADO,
					documentoId: existente.id.value,
				})
			}

			const novo = Documento.criar({
				clienteId: negociacao.clienteId.value,
				negociacaoId: negociacao.id.value,
				tipo: TipoDocumento.PERSONALIZADO,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: input.nomeArquivo,
				contentType: input.contentType,
				tamanhoBytes: input.tamanhoBytes,
				anexadoPor: usuario.id,
				tentativa: (await this.documentos.ultimaTentativaDaVaga(vaga.id.value, transaction)) + 1,
				personalizado: { id: vaga.id.value, nome: vaga.nome, descricao: vaga.descricao },
			})
			/** Duas abas na mesma vaga: quem arbitra é o índice único da vaga, e a derrota vira erro de negócio. */
			try {
				await this.documentos.save(novo, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.DOCUMENTO_PERSONALIZADO_VIVO_UNICO)) {
					throw new BaseError<ApplicationErrors>('DOCUMENTO_JA_ANEXADO', {
						tipo: TipoDocumento.PERSONALIZADO,
					})
				}
				throw erro
			}
			await this.auditar(transaction, ctx, {
				entidade: 'documento',
				entidadeId: novo.id.value,
				clienteId: novo.clienteId.value,
				dados: { situacao: novo.situacao, retomada: false, vagaNova },
			})
			return novo
		})

		const { url, expiresAt } = await this.storage.signedUploadUrl(documento.chave)
		return {
			documentoId: documento.id.value,
			personalizadoId: documento.personalizado?.id.value ?? '',
			uploadUrl: url,
			expiresAt,
		}
	}
}
