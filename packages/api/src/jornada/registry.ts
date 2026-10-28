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
	AvisoDaPreAprovacao,
	ConferirDocumentoDaPreAprovacao,
	CriarConta,
	DevolverDocumentoDaPreAprovacao,
	EnviarParaAnalise,
	InformarContatoDaJornada,
	InformarRenda,
	IniciarJornada,
	LiberarJornadaSemConsulta,
	LiberarPreAprovacaoRecusada,
	ListarPreAprovacoes,
	ObterJornada,
	ObterPreAprovacao,
	RecusarPreAprovacao,
} from './usecases'

const usecases = [
	{ token: AplicarResultadoDeCredito, instance: AplicarResultadoDeCredito },
	{ token: AvaliarCreditoDaJornada, instance: AvaliarCreditoDaJornada },
	{ token: CriarConta, instance: CriarConta },
	{ token: EnviarParaAnalise, instance: EnviarParaAnalise },
	{ token: IniciarJornada, instance: IniciarJornada },
	{ token: InformarContatoDaJornada, instance: InformarContatoDaJornada },
	{ token: InformarRenda, instance: InformarRenda },
	{ token: LiberarJornadaSemConsulta, instance: LiberarJornadaSemConsulta },
	{ token: ObterJornada, instance: ObterJornada },
	{ token: ListarPreAprovacoes, instance: ListarPreAprovacoes },
	{ token: ObterPreAprovacao, instance: ObterPreAprovacao },
	{ token: RecusarPreAprovacao, instance: RecusarPreAprovacao },
	{ token: ConferirDocumentoDaPreAprovacao, instance: ConferirDocumentoDaPreAprovacao },
	{ token: DevolverDocumentoDaPreAprovacao, instance: DevolverDocumentoDaPreAprovacao },
	{ token: LiberarPreAprovacaoRecusada, instance: LiberarPreAprovacaoRecusada },
	{ token: AvisoDaPreAprovacao, instance: AvisoDaPreAprovacao },
	// as leituras do Hub vão ao Postgres nos três modos, como as do módulo `hub`
	{ token: LeiturasDaPreAprovacao, instance: DrizzleLeiturasDaPreAprovacao },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: JornadaRepository, instance: MockJornadaRepository }, ...usecases],
	integration: [{ token: JornadaRepository, instance: DrizzleJornadaRepository }, ...usecases],
	real: [{ token: JornadaRepository, instance: DrizzleJornadaRepository }, ...usecases],
}
