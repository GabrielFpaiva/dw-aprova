// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { correspondenteDe } from './recorte'

export const DocumentoEmRevisaoInputSchema = z.object({ id: z.uuid() })

export const DocumentoEmRevisaoOutputSchema = z.object({
	id: z.string(),
	tipo: z.string(),
	situacao: z.enum(['AGUARDANDO_REVISAO', 'APROVADO', 'DEVOLVIDO']),
	cliente: z.string(),
	anexadoPor: z.string().nullable(),
	origem: z.enum(['APP', 'WHATSAPP']),
	enviadoEm: z.date(),
	tamanhoBytes: z.number(),
	nomeArquivo: z.string(),
	tentativa: z.number(),
	anteriorDevolvidaEm: z.date().nullable(),
	processoId: z.string().nullable(),
	/** O nome e a descrição do documento personalizado (task 89); nulos nos tipos da lista. */
	nome: z.string().nullable(),
	descricao: z.string().nullable(),
})

/**
 * C03 / C07 · O documento em revisão. É a moldura da tela; a abertura auditada continua sendo
 * `GET /documentos/:id` (`ObterDocumento`), que a página chama junto — "toda abertura vai para
 * a auditoria" é regra do módulo `documento`, não desta leitura.
 */
@injectable()
export class DocumentoEmRevisao extends Handler<
	typeof DocumentoEmRevisaoInputSchema,
	typeof DocumentoEmRevisaoOutputSchema
> {
	readonly name = 'hub_documento_em_revisao'
	readonly auditoria = 'somente-leitura'
	/** A gerente revê o documento no lugar do correspondente (21/12; revisão da #441), de qualquer processo. */
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = DocumentoEmRevisaoInputSchema
	readonly outputSchema = DocumentoEmRevisaoOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const documento = await this.leituras.documentoEmRevisao(
			input.id,
			ctx.usuario?.papel === Papel.GERENTE ? null : correspondenteDe(ctx),
		)
		if (!documento) throw new BaseError('DOCUMENTO_NAO_ENCONTRADO', { id: input.id })
		return documento
	}
}
