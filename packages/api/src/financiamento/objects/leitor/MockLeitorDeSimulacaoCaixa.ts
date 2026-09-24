import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import type { ApplicationErrors } from '../../errors'
import { LeitorDeSimulacaoCaixa, type LeituraDaSimulacao } from './LeitorDeSimulacaoCaixa'

/** Devolve o que o teste configurar, sem abrir PDF; `reconhece = false` simula o arquivo errado. */
@injectable()
export class MockLeitorDeSimulacaoCaixa extends LeitorDeSimulacaoCaixa {
	resultado: LeituraDaSimulacao = { campos: {}, naoEncontrados: [] }
	reconhece = true
	readonly lidos: Uint8Array[] = []
	async ler(bytes: Uint8Array): Promise<LeituraDaSimulacao> {
		this.lidos.push(bytes)
		if (!this.reconhece) throw new BaseError<ApplicationErrors>('PDF_NAO_RECONHECIDO')
		return structuredClone(this.resultado)
	}
}
