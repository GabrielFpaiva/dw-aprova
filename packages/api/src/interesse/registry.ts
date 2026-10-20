import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleInteresseRepository,
	DrizzleLeituraDoInteresseNoApp,
	InteresseRepository,
	LeituraDoInteresseNoApp,
	MockInteresseRepository,
	MockLeituraDoInteresseNoApp,
} from './repositories'
import {
	AvancarInteresse,
	EncerrarInteresse,
	ListarInteresses,
	ObterMeuInteresse,
	RegistrarInteresse,
	RegistrarInteresseDoCorretor,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AvancarInteresse, instance: AvancarInteresse },
	{ token: EncerrarInteresse, instance: EncerrarInteresse },
	{ token: ListarInteresses, instance: ListarInteresses },
	{ token: ObterMeuInteresse, instance: ObterMeuInteresse },
	{ token: RegistrarInteresse, instance: RegistrarInteresse },
	{ token: RegistrarInteresseDoCorretor, instance: RegistrarInteresseDoCorretor },
]

/**
 * Só os tokens deste módulo. `ClienteRepository` e `UnidadeRepository` são registrados pelos
 * registries de origem — em produção, pelo `src/index.ts`; no teste, passando os três
 * registries para o `TestBed`. Registrar de novo aqui criaria uma segunda implementação do
 * mesmo token e o container passaria a resolver a última que entrou.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: InteresseRepository, instance: MockInteresseRepository },
		{ token: LeituraDoInteresseNoApp, instance: MockLeituraDoInteresseNoApp },
		...usecases,
	],
	integration: [
		{ token: InteresseRepository, instance: DrizzleInteresseRepository },
		{ token: LeituraDoInteresseNoApp, instance: DrizzleLeituraDoInteresseNoApp },
		...usecases,
	],
	real: [
		{ token: InteresseRepository, instance: DrizzleInteresseRepository },
		{ token: LeituraDoInteresseNoApp, instance: DrizzleLeituraDoInteresseNoApp },
		...usecases,
	],
}
