import { injectable } from 'tsyringe-neo'
import { type AcessoNegado, RegistroDeAcessoNegado } from './RegistroDeAcessoNegado'

@injectable()
export class MockRegistroDeAcessoNegado extends RegistroDeAcessoNegado {
	readonly registros: AcessoNegado[] = []

	async registrar(input: AcessoNegado): Promise<void> {
		this.registros.push(input)
	}
}
