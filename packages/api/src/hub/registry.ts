import type { InstanceRegistry } from '@shared/types/Registry'
import { Relogio, RelogioDoSistema } from './objects'
import { DrizzleLeiturasDoHub, LeiturasDoHub } from './repositories'
import {
	CarteiraDeClientes,
	DetalheDaNegociacao,
	DetalheDoCliente,
	DetalheDoProcesso,
	FilaDeLeads,
	FilaDeProcessos,
	ListaDeNegociacoes,
	VisaoGeralAdmin,
} from './usecases'

const instancias: InstanceRegistry['mock'] = [
	// O lado de leitura é a consulta: Drizzle nos três modos (ver LeiturasDoHub).
	{ token: LeiturasDoHub, instance: DrizzleLeiturasDoHub },
	{ token: Relogio, instance: RelogioDoSistema },
	{ token: VisaoGeralAdmin, instance: VisaoGeralAdmin },
	{ token: FilaDeLeads, instance: FilaDeLeads },
	{ token: CarteiraDeClientes, instance: CarteiraDeClientes },
	{ token: DetalheDoCliente, instance: DetalheDoCliente },
	{ token: ListaDeNegociacoes, instance: ListaDeNegociacoes },
	{ token: DetalheDaNegociacao, instance: DetalheDaNegociacao },
	{ token: FilaDeProcessos, instance: FilaDeProcessos },
	{ token: DetalheDoProcesso, instance: DetalheDoProcesso },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: instancias,
	integration: instancias,
	real: instancias,
}
