import { injectable } from 'tsyringe-neo'
import { TriagensDelegadas } from './TriagensDelegadas'

/** Os testes de mock da equipe não montam lead: nenhuma triagem delegada a devolver. */
@injectable()
export class MockTriagensDelegadas extends TriagensDelegadas {
	async devolverAoGerente(): Promise<string[]> {
		return []
	}
}
