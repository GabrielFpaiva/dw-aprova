import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { getDocumentProxy } from 'unpdf'
import type { ApplicationErrors } from '../../errors'
import { type ItemDeTexto, LeitorDeSimulacaoCaixa, type LeituraDaSimulacao } from './LeitorDeSimulacaoCaixa'
import { lerItens } from './lerItens'

/**
 * A leitura com o pdf.js (via `unpdf`, sem dependência nativa). O PDF do simulador é gerado por
 * sistema, então o texto sai com posição e não precisa de OCR. A página 1 tem o título e o
 * resultado; o que transborda dela (as perguntas, com mais proponentes na tabela) vai para a 2.
 * Texto depois da página 1 não recusa mais o PDF (anexo B, item 37): a regra "página 2 em branco"
 * saiu de um PDF real só. As páginas seguintes entram abaixo da 1, com o y descontado da altura
 * das de cima, e a leitura por posição segue igual.
 */
@injectable()
export class UnpdfLeitorDeSimulacaoCaixa extends LeitorDeSimulacaoCaixa {
	async ler(bytes: Uint8Array): Promise<LeituraDaSimulacao> {
		const [primeira, ...seguintes] = await this.paginas(bytes)
		if (!primeira) throw new BaseError<ApplicationErrors>('PDF_NAO_RECONHECIDO', { motivo: 'páginas' })
		return lerItens(primeira, seguintes.flat())
	}

	private async paginas(bytes: Uint8Array): Promise<ItemDeTexto[][]> {
		try {
			// Cópia: o pdf.js transfere o buffer que recebe, e o chamador ainda pode precisar dele.
			const pdf = await getDocumentProxy(new Uint8Array(bytes))
			const paginas: ItemDeTexto[][] = []
			let descida = 0
			for (let n = 1; n <= pdf.numPages; n++) {
				const pagina = await pdf.getPage(n)
				const { items } = await pagina.getTextContent()
				paginas.push(
					items
						.filter((i): i is typeof i & { str: string; transform: number[]; width: number } => 'str' in i)
						.filter(i => i.str.trim() !== '')
						.map(i => ({
							str: i.str,
							x: i.transform[4] as number,
							y: (i.transform[5] as number) - descida,
							largura: i.width,
						})),
				)
				descida += pagina.getViewport({ scale: 1 }).height
			}
			return paginas
		} catch {
			// PDF corrompido ou de outro tipo: não é o do simulador. O motivo técnico não sai para a tela.
			throw new BaseError<ApplicationErrors>('PDF_NAO_RECONHECIDO', { motivo: 'ilegível' })
		}
	}
}
