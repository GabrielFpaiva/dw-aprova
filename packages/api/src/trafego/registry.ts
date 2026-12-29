import { Relogio, RelogioDoSistema } from '@hub/objects'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleTrafegoRepository,
	GraphLeitorDeAnuncios,
	LeitorDeAnuncios,
	MockLeitorDeAnuncios,
	TrafegoRepository,
} from './repositories'
import { GuardarLeituraDaMeta, TrafegoDoGerente } from './usecases'

/** O lado de leitura é a consulta: Drizzle nos três modos, como no Hub. */
const leitura: InstanceRegistry['mock'] = [
	{ token: TrafegoRepository, instance: DrizzleTrafegoRepository },
	{ token: Relogio, instance: RelogioDoSistema },
	{ token: TrafegoDoGerente, instance: TrafegoDoGerente },
	{ token: GuardarLeituraDaMeta, instance: GuardarLeituraDaMeta },
]
const comMock: InstanceRegistry['mock'] = [
	...leitura,
	{ token: LeitorDeAnuncios, instance: MockLeitorDeAnuncios },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: comMock,
	integration: comMock,
	real: [...leitura, { token: LeitorDeAnuncios, instance: GraphLeitorDeAnuncios }],
}
