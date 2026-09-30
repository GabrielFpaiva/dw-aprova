import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleEmpreendimentoRepository,
	DrizzleUnidadeRepository,
	EmpreendimentoRepository,
	MockEmpreendimentoRepository,
	MockUnidadeRepository,
	UnidadeRepository,
} from './repositories'
import {
	BloquearUnidade,
	CriarEmpreendimento,
	CriarUnidade,
	EditarEmpreendimento,
	EditarUnidade,
	IniciarEnvioDaGaleria,
	LiberarUnidade,
	ListarEmpreendimentos,
	ListarUnidades,
	ObterEmpreendimento,
	ObterHistoricoDaUnidade,
	OcultarEmpreendimento,
	PublicarEmpreendimento,
	VitrineDeEmpreendimentos,
} from './usecases'

const usecases = [
	CriarEmpreendimento,
	EditarEmpreendimento,
	PublicarEmpreendimento,
	OcultarEmpreendimento,
	IniciarEnvioDaGaleria,
	ListarEmpreendimentos,
	ObterEmpreendimento,
	CriarUnidade,
	EditarUnidade,
	ListarUnidades,
	BloquearUnidade,
	LiberarUnidade,
	ObterHistoricoDaUnidade,
	VitrineDeEmpreendimentos,
].map(instance => ({ token: instance, instance }))
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: EmpreendimentoRepository, instance: MockEmpreendimentoRepository },
		{ token: UnidadeRepository, instance: MockUnidadeRepository },
		...usecases,
	],
	integration: [
		{ token: EmpreendimentoRepository, instance: DrizzleEmpreendimentoRepository },
		{ token: UnidadeRepository, instance: DrizzleUnidadeRepository },
		...usecases,
	],
	real: [
		{ token: EmpreendimentoRepository, instance: DrizzleEmpreendimentoRepository },
		{ token: UnidadeRepository, instance: DrizzleUnidadeRepository },
		...usecases,
	],
}
