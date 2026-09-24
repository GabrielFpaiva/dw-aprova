import { BaseError } from '@shared/types/BaseError'
import { MAXIMO_DA_COPIA_BYTES } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
import type { DadosDoTitular } from '@titular/repositories/LeiturasDaCopia'
import { injectable } from 'tsyringe-neo'
import { type ArquivoDaCopia, MontadorDaCopia } from './MontadorDaCopia'

/**
 * Montador de mentira para os testes de usecase: o PDF é o JSON dos dados, e o zip é a lista dos
 * nomes. Guarda o que recebeu, para o teste conferir o que o usecase mandou montar.
 *
 * `estourar` faz o zip falhar com `COPIA_GRANDE_DEMAIS` sem precisar de 200 MB de documento.
 */
@injectable()
export class MockMontadorDaCopia extends MontadorDaCopia {
	dados: DadosDoTitular | null = null
	nomes: string[] = []
	estourar = false

	async pdf(dados: DadosDoTitular): Promise<Uint8Array> {
		this.dados = dados
		return new TextEncoder().encode(JSON.stringify(dados))
	}

	zip(arquivos: AsyncIterable<ArquivoDaCopia>, limite = MAXIMO_DA_COPIA_BYTES): ReadableStream<Uint8Array> {
		const montador = this
		return new ReadableStream({
			async start(controle) {
				montador.nomes = []
				for await (const arquivo of arquivos) montador.nomes.push(arquivo.nome)
				if (montador.estourar) {
					controle.error(new BaseError<ApplicationErrors>('COPIA_GRANDE_DEMAIS', { limite }))
					return
				}
				controle.enqueue(new TextEncoder().encode(montador.nomes.join('\n')))
				controle.close()
			},
		})
	}
}
