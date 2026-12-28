import { Relogio, RelogioDoSistema } from '@hub/objects'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleTrafegoRepository,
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
]
const comMock: InstanceRegistry['mock'] = [
	...leitura,
	{ token: LeitorDeAnuncios, instance: MockLeitorDeAnuncios },
	{ token: GuardarLeituraDaMeta, instance: GuardarLeituraDaMeta },
]

/** `real` não lê a Meta enquanto a chave `ads_read` não chega: sem ela, não há `LeitorDeAnuncios` de verdade. */
export const INSTANCE_REGISTRY: InstanceRegistry = { mock: comMock, integration: comMock, real: leitura }
