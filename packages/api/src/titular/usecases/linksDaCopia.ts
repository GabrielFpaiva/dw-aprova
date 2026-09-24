import type { CopiaStorage } from '@shared/storage'
import type { CopiaDoPedido } from '@titular/entities'
import { VALIDADE_DO_LINK_HORAS } from '@titular/enums'
import type { LinksDaCopia } from '@titular/objects'

/**
 * Duas URLs novas a cada pedido: nenhuma é guardada, e o reenvio assina de novo. Valem
 * `VALIDADE_DO_LINK_HORAS`, ou menos, se a cópia sair do bucket antes — link que aponta para
 * arquivo apagado seria promessa quebrada.
 */
export async function linksDaCopia(
	copias: CopiaStorage,
	copia: CopiaDoPedido,
	agora = new Date(),
): Promise<LinksDaCopia> {
	const restante = Math.floor((copia.expiraEm.getTime() - agora.getTime()) / 1000)
	const segundos = Math.max(1, Math.min(VALIDADE_DO_LINK_HORAS * 3600, restante))
	const [pdf, zip] = await Promise.all([
		copias.urlAssinada(copia.chavePdf, segundos),
		copias.urlAssinada(copia.chaveZip, segundos),
	])
	const validoAte = pdf.expiresAt.getTime() < zip.expiresAt.getTime() ? pdf.expiresAt : zip.expiresAt
	return { pdf: pdf.url, zip: zip.url, validoAte }
}
