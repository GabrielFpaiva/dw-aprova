import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { getDocumentProxy } from 'unpdf'
import type { ApplicationErrors } from '../../errors'
import { type ItemDeTexto, LeitorDeSimulacaoCaixa, type LeituraDaSimulacao } from './LeitorDeSimulacaoCaixa'
import { lerItens } from './lerItens'

/**
 * A leitura com o pdf.js (via `unpdf`, sem dependência nativa). O PDF do simulador é gerado por
 * sistema, então o texto sai com posição e não precisa de OCR. A página 1 tem tudo; a 2 vem em
 * branco, e texto fora da página 1 quer dizer que não é o simulador.
 */
@injectable()
export class UnpdfLeitorDeSimulacaoCaixa extends LeitorDeSimulacaoCaixa {
	async ler(bytes: Uint8Array): Promise<LeituraDaSimulacao> {
		const paginas = await this.paginas(bytes)
		if (paginas.length === 0 || paginas.slice(1).some(p => p.length > 0))
			throw new BaseError<ApplicationErrors>('PDF_NAO_RECONHECIDO', { motivo: 'páginas' })
		return lerItens(paginas[0] as ItemDeTexto[])
	}

	private async paginas(bytes: Uint8Array): Promise<ItemDeTexto[][]> {
		try {
			// Cópia: o pdf.js transfere o buffer que recebe, e o chamador ainda pode precisar dele.
			const pdf = await getDocumentProxy(new Uint8Array(bytes))
			const paginas: ItemDeTexto[][] = []
			for (let n = 1; n <= pdf.numPages; n++) {
				const { items } = await (await pdf.getPage(n)).getTextContent()
				paginas.push(
					items
						.filter((i): i is typeof i & { str: string; transform: number[]; width: number } => 'str' in i)
						.filter(i => i.str.trim() !== '')
						.map(i => ({
							str: i.str,
							x: i.transform[4] as number,
							y: i.transform[5] as number,
							largura: i.width,
						})),
				)
			}
			return paginas
		} catch {
			// PDF corrompido ou de outro tipo: não é o do simulador. O motivo técnico não sai para a tela.
			throw new BaseError<ApplicationErrors>('PDF_NAO_RECONHECIDO', { motivo: 'ilegível' })
		}
	}
}
