import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleJornadaRepository, JornadaRepository, MockJornadaRepository } from './repositories'
import {
	AplicarResultadoDeCredito,
	AvaliarCreditoDaJornada,
	IniciarJornada,
	LiberarJornadaSemConsulta,
	ObterJornada,
} from './usecases'

const usecases = [
	{ token: AplicarResultadoDeCredito, instance: AplicarResultadoDeCredito },
	{ token: AvaliarCreditoDaJornada, instance: AvaliarCreditoDaJornada },
	{ token: IniciarJornada, instance: IniciarJornada },
	{ token: LiberarJornadaSemConsulta, instance: LiberarJornadaSemConsulta },
	{ token: ObterJornada, instance: ObterJornada },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: JornadaRepository, instance: MockJornadaRepository }, ...usecases],
	integration: [{ token: JornadaRepository, instance: DrizzleJornadaRepository }, ...usecases],
	real: [{ token: JornadaRepository, instance: DrizzleJornadaRepository }, ...usecases],
}
