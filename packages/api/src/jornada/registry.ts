import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleJornadaRepository,
	DrizzleLeiturasDaPreAprovacao,
	JornadaRepository,
	LeiturasDaPreAprovacao,
	MockJornadaRepository,
} from './repositories'
import {
	AplicarResultadoDeCredito,
	AvaliarCreditoDaJornada,
	EnviarParaAnalise,
	InformarRenda,
	IniciarJornada,
	LiberarJornadaSemConsulta,
	ListarPreAprovacoes,
	ObterJornada,
	ObterPreAprovacao,
} from './usecases'

const usecases = [
	{ token: AplicarResultadoDeCredito, instance: AplicarResultadoDeCredito },
	{ token: AvaliarCreditoDaJornada, instance: AvaliarCreditoDaJornada },
	{ token: EnviarParaAnalise, instance: EnviarParaAnalise },
	{ token: IniciarJornada, instance: IniciarJornada },
	{ token: InformarRenda, instance: InformarRenda },
	{ token: LiberarJornadaSemConsulta, instance: LiberarJornadaSemConsulta },
	{ token: ObterJornada, instance: ObterJornada },
	{ token: ListarPreAprovacoes, instance: ListarPreAprovacoes },
	{ token: ObterPreAprovacao, instance: ObterPreAprovacao },
	// as leituras do Hub vão ao Postgres nos três modos, como as do módulo `hub`
	{ token: LeiturasDaPreAprovacao, instance: DrizzleLeiturasDaPreAprovacao },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: JornadaRepository, instance: MockJornadaRepository }, ...usecases],
	integration: [{ token: JornadaRepository, instance: DrizzleJornadaRepository }, ...usecases],
	real: [{ token: JornadaRepository, instance: DrizzleJornadaRepository }, ...usecases],
}
