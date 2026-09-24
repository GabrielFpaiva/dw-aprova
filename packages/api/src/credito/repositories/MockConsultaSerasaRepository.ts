import { ConsultaSerasa } from '@credito/entities'
import { ResultadoConsulta } from '@credito/enums'
import { injectable } from 'tsyringe-neo'
import { ConsultaSerasaRepository } from './ConsultaSerasaRepository'

/** Copia na escrita e na leitura, como o `MockJornadaRepository`, para não afirmar persistência sem `save`. */
const copiar = (c: ConsultaSerasa): ConsultaSerasa =>
	ConsultaSerasa.restore({
		id: c.id.value,
		cpf: c.cpf.value,
		resultado: c.resultado,
		consultadaEm: c.consultadaEm,
		validaAte: c.validaAte,
		autorId: c.autorId,
		consentimento: c.consentimento,
		tentativas: c.tentativas,
		erro: c.erro,
	})

@injectable()
export class MockConsultaSerasaRepository extends ConsultaSerasaRepository {
	private readonly registros = new Map<string, ConsultaSerasa>()

	async findValida(cpf: string, agora: Date): Promise<ConsultaSerasa | null> {
		const validas = [...this.registros.values()]
			.filter(c => c.cpf.value === cpf && c.valeEm(agora))
			.sort((a, b) => b.validaAte.getTime() - a.validaAte.getTime())
		return validas[0] ? copiar(validas[0]) : null
	}

	async findPendente(cpf: string): Promise<ConsultaSerasa | null> {
		const pendentes = [...this.registros.values()]
			.filter(c => c.cpf.value === cpf && c.resultado === ResultadoConsulta.FALHOU)
			.sort((a, b) => a.consultadaEm.getTime() - b.consultadaEm.getTime())
		return pendentes[0] ? copiar(pendentes[0]) : null
	}

	/**
	 * Nada a travar: o Mock não tem transação para segurar. A corrida que a trava evita é entre
	 * conexões do Postgres, e é testada no Drizzle.
	 */
	async travarCpf(): Promise<void> {}

	async pendentesVencidas(
		agora: Date,
		{ teto, intervaloMs, limite }: { teto: number; intervaloMs: number; limite: number },
	): Promise<ConsultaSerasa[]> {
		return [...this.registros.values()]
			.filter(
				c =>
					c.resultado === ResultadoConsulta.FALHOU &&
					c.tentativas < teto &&
					c.consultadaEm.getTime() <= agora.getTime() - intervaloMs,
			)
			.sort((a, b) => a.consultadaEm.getTime() - b.consultadaEm.getTime())
			.slice(0, limite)
			.map(copiar)
	}

	async save(consulta: ConsultaSerasa): Promise<void> {
		this.registros.set(consulta.id.value, copiar(consulta))
	}
}
