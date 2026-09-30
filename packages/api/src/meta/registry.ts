import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleMetaDeVendaRepository,
	MetaDeVendaRepository,
	MockMetaDeVendaRepository,
} from './repositories'
import { DefinirMeta } from './usecases'

const usecases: InstanceRegistry['mock'] = [{ token: DefinirMeta, instance: DefinirMeta }]

/**
 * Só os tokens deste módulo. `UsuarioRepository` vem do registry da equipe — no teste, passando os
 * dois ao `TestBed`; em produção, pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: MetaDeVendaRepository, instance: MockMetaDeVendaRepository }, ...usecases],
	integration: [{ token: MetaDeVendaRepository, instance: DrizzleMetaDeVendaRepository }, ...usecases],
	real: [{ token: MetaDeVendaRepository, instance: DrizzleMetaDeVendaRepository }, ...usecases],
}
