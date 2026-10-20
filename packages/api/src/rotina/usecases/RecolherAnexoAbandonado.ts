import type { ApplicationErrors } from '@documento/errors'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { DocumentoRepository } from '@documento/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RecolherAnexoAbandonadoInputSchema = z.object({
	documentoId: z.uuid(),
	clienteId: z.uuid(),
	enviadoEm: z.coerce.date(),
	horas: z.number().int().positive(),
})

export const RecolherAnexoAbandonadoOutputSchema = z.object({ recolhido: z.literal(true) })

/**
 * Tira de `ENVIANDO` o upload que o navegador nunca confirmou.
 *
 * **O que isto conserta não é sujeira, é um bloqueio.** `ENVIANDO` é uma situação viva, então a
 * linha abandonada ocupa a vaga do índice `documento_tipo_vivo_unico`. O `IniciarAnexo` só
 * reaproveita essa linha quando o arquivo novo bate em nome, tipo e tamanho — no retry real, em
 * que a pessoa escaneia de novo, ele responde `DOCUMENTO_JA_ANEXADO`. Sem esta varredura, aquele
 * tipo de documento fica travado para o cliente até alguém mexer no banco.
 *
 * **Não toca no arquivo do Storage.** O objeto fica onde está: o prazo de guarda é decisão de
 * LGPD que a DW ainda não tomou (ver `docs/dw-hub-infra-backlog.md`), e apagar antes disso seria
 * escolher por ela. A linha fica como rastro de que houve uma tentativa.
 */
@injectable()
export class RecolherAnexoAbandonado extends Handler<
	typeof RecolherAnexoAbandonadoInputSchema,
	typeof RecolherAnexoAbandonadoOutputSchema
> {
	readonly name = 'recolher_anexo_abandonado'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = RecolherAnexoAbandonadoInputSchema
	readonly outputSchema = RecolherAnexoAbandonadoOutputSchema

	constructor(private readonly documentos: DocumentoRepository) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			// com a trava: lido sem ela, a confirmação que fizesse o commit no meio seria sobrescrita (review da #291)
			const documento = await this.documentos.findByIdForUpdate(input.documentoId, tx)
			if (!documento) {
				throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO')
			}

			/**
			 * Se a confirmação (`ConfirmarAnexo`, ou a do app, `ConfirmarEnvioDaLeva`) chegou entre a listagem e aqui, a
			 * transição recusa e a rotina conta como falha — que é o certo: a corrida existe, e quem ganhou foi o upload.
			 */
			documento.abandonar()
			await this.documentos.save(documento, tx)
			await this.auditar(tx, ctx, {
				entidade: 'documento',
				entidadeId: documento.id.value,
				clienteId: input.clienteId,
				dados: { enviadoEm: input.enviadoEm.toISOString(), horas: input.horas },
			})

			return { recolhido: true as const }
		})
	}
}
