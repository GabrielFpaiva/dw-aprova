// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
import { planoDoEnvio } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import type { ApplicationErrors as NegociacaoErrors } from '@negociacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthErrors } from '@shared/auth'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { ArquivoDocumentoSchema } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { abertasDoCliente } from './abertasDoCliente'
import { exigirDentroDoLimite } from './exigirDentroDoLimite'

export const IniciarEnvioDaLevaInputSchema = ArquivoDocumentoSchema.extend({ tipo: z.enum(TipoDocumento) })
export const IniciarEnvioDaLevaOutputSchema = z.object({
	documentoId: z.string(),
	uploadUrl: z.string(),
	expiresAt: z.date(),
})

/**
 * Primeiro passo do envio da segunda leva, ou do reenvio do devolvido, pelo app (task 31, decisão 1). O mesmo molde
 * do `IniciarAnexo`: a linha nasce em `ENVIANDO` e a URL assinada sai fora da transação.
 *
 * A negociação é travada antes de ler as vagas: dois toques ao mesmo tempo esperam um pelo outro, e o segundo
 * encontra a intenção do primeiro (Review Focus 1). A ordem negociação → documento é a do `IniciarAnexo`. O que fazer
 * com a vaga (retomar, criar, abandonar o envio do app que a prende, recusar) é de `planoDoEnvio`, que conta por vaga:
 * o contracheque tem duas.
 */
@injectable()
export class IniciarEnvioDaLeva extends Handler<
	typeof IniciarEnvioDaLevaInputSchema,
	typeof IniciarEnvioDaLevaOutputSchema
> {
	readonly name = 'iniciar_envio_da_leva'
	readonly auditoria = 'registra'
	/** Público no sentido de não exigir conta: quem chega aqui traz o token curto do app. */
	override readonly publico = true
	readonly inputSchema = IniciarEnvioDaLevaInputSchema
	readonly outputSchema = IniciarEnvioDaLevaOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const clienteId = ctx.clienteId
		const documento = await this.withTransaction(ctx, async tx => {
			await exigirDentroDoLimite(input.tamanhoBytes, tx)
			const ativa = await this.negociacoes.findAtivaDoCliente(clienteId, tx)
			// travada e relida: o encerramento trava a mesma linha, e a ativa lida antes pode ter acabado de encerrar
			const travada = ativa ? await this.negociacoes.findByIdTravada(ativa.id.value, tx) : null
			if (!travada?.estaAtiva) throw new BaseError<NegociacaoErrors>('NEGOCIACAO_NAO_ENCONTRADA')
			const negociacaoId = travada.id.value

			const cliente = await this.clientes.findById(clienteId, tx)
			const doCliente = await this.documentos.findDoCliente(clienteId, tx)
			const abertas = await abertasDoCliente(this.documentos, clienteId, doCliente, tx)
			const plano = planoDoEnvio({
				renda: cliente?.renda?.tipo ?? null,
				// a certidão da segunda leva sai do estado civil (task 105)
				estadoCivil: cliente?.estadoCivil ?? null,
				documentos: doCliente,
				negociacaoId,
				abertas,
				tipo: input.tipo,
				arquivo: input,
			})
			if ('recusa' in plano) throw new BaseError<ApplicationErrors>(plano.recusa, { tipo: input.tipo })
			if (plano.acao === 'RETOMAR') {
				await this.registrar(tx, ctx, plano.documento, true)
				return plano.documento
			}
			for (const preso of plano.abandonar) {
				preso.abandonar()
				await this.documentos.save(preso, tx)
				await this.registrar(tx, ctx, preso, false)
			}

			const tentativa = (await this.documentos.ultimaTentativa(clienteId, input.tipo, negociacaoId, tx)) + 1
			const novo = Documento.criar({
				clienteId,
				negociacaoId,
				tipo: input.tipo,
				origem: OrigemDocumento.APP,
				nomeArquivo: input.nomeArquivo,
				contentType: input.contentType,
				tamanhoBytes: input.tamanhoBytes,
				anexadoPor: null,
				tentativa,
			})
			/**
			 * Com a trava, o índice único não deveria disparar: é a última linha de defesa (um anexo do Hub que não
			 * passasse pela mesma trava). A derrota vira erro de negócio, não um 500.
			 */
			try {
				await this.documentos.save(novo, tx)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.DOCUMENTO_TIPO_VIVO_UNICO))
					throw new BaseError<ApplicationErrors>('DOCUMENTO_JA_ANEXADO', { tipo: input.tipo })
				throw erro
			}
			await this.registrar(tx, ctx, novo, false)
			return novo
		})

		// fora da transação, como no `IniciarAnexo`: assinar a URL é rede, e não prende conexão do Postgres
		const { url, expiresAt } = await this.storage.signedUploadUrl(documento.chave)
		return { documentoId: documento.id.value, uploadUrl: url, expiresAt }
	}

	private registrar(tx: Transaction, ctx: ExecutionContext, documento: Documento, retomada: boolean) {
		return this.auditar(tx, ctx, {
			entidade: 'documento',
			entidadeId: documento.id.value,
			clienteId: documento.clienteId.value,
			dados: { tipo: documento.tipo, situacao: documento.situacao, retomada },
		})
	}
}
