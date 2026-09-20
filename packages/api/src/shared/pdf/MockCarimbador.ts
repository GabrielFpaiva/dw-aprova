import { injectable } from 'tsyringe-neo'
import { Carimbador, type Marca } from './Carimbador'

/** Prefixo reconhecível, para o teste do usecase afirmar que o carimbo passou por aqui sem abrir PDF. */
const PREFIXO_CARIMBADO = 'CARIMBADO:'

/**
 * Devolve bytes de mentira e guarda a última `Marca` recebida, para o usecase ser testado
 * sem renderizar PDF de verdade.
 */
@injectable()
export class MockCarimbador extends Carimbador {
	ultimaMarca: Marca | undefined

	async carimbar(_bytes: Uint8Array, _contentType: string, marca: Marca): Promise<Uint8Array> {
		this.ultimaMarca = marca

		return new TextEncoder().encode(`${PREFIXO_CARIMBADO}${marca.nome}|${marca.registroId}`)
	}
}
