import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	LeitorDeSimulacaoCaixa,
	MockLeitorDeSimulacaoCaixa,
	UnpdfLeitorDeSimulacaoCaixa,
} from './objects/leitor'
import {
	DrizzleProcessoCaixaRepository,
	DrizzleRetornoCaixaRepository,
	DrizzleSimulacaoRepository,
	MockProcessoCaixaRepository,
	MockRetornoCaixaRepository,
	MockSimulacaoRepository,
	ProcessoCaixaRepository,
	RetornoCaixaRepository,
	SimulacaoRepository,
} from './repositories'
import {
	AbrirProcessoCaixa,
	AvancarEtapaBancaria,
	BaixarAssinado,
	BaixarFormulario,
	BaixarPdfDaSimulacao,
	BaixarPrintDaAnalise,
	IniciarAssinado,
	IniciarFormulario,
	IniciarPdfDaSimulacao,
	IniciarPrintDaAnalise,
	LerPdfDaSimulacao,
	LiberarFormulario,
	ListarPendencias,
	ListarProcessos,
	ObterMeuFinanciamento,
	ObterProcesso,
	RefazerSimulacao,
	RegistrarAceiteDaSimulacao,
	RegistrarAnaliseDeCredito,
	RegistrarAssinadoRecebido,
	RegistrarContratoAssinado,
	RegistrarEntrevistaDaRendaInformal,
	RegistrarEnvioACaixa,
	RegistrarRetorno,
	RegistrarSimulacao,
	ResolverPendencia,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AbrirProcessoCaixa, instance: AbrirProcessoCaixa },
	{ token: IniciarPdfDaSimulacao, instance: IniciarPdfDaSimulacao },
	{ token: BaixarPdfDaSimulacao, instance: BaixarPdfDaSimulacao },
	{ token: LerPdfDaSimulacao, instance: LerPdfDaSimulacao },
	{ token: RegistrarAnaliseDeCredito, instance: RegistrarAnaliseDeCredito },
	{ token: IniciarPrintDaAnalise, instance: IniciarPrintDaAnalise },
	{ token: BaixarPrintDaAnalise, instance: BaixarPrintDaAnalise },
	{ token: RegistrarSimulacao, instance: RegistrarSimulacao },
	{ token: RegistrarEnvioACaixa, instance: RegistrarEnvioACaixa },
	{ token: AvancarEtapaBancaria, instance: AvancarEtapaBancaria },
	{ token: RegistrarRetorno, instance: RegistrarRetorno },
	{ token: ResolverPendencia, instance: ResolverPendencia },
	{ token: RegistrarAceiteDaSimulacao, instance: RegistrarAceiteDaSimulacao },
	{ token: RefazerSimulacao, instance: RefazerSimulacao },
	{ token: IniciarFormulario, instance: IniciarFormulario },
	{ token: LiberarFormulario, instance: LiberarFormulario },
	{ token: BaixarFormulario, instance: BaixarFormulario },
	{ token: RegistrarEntrevistaDaRendaInformal, instance: RegistrarEntrevistaDaRendaInformal },
	{ token: IniciarAssinado, instance: IniciarAssinado },
	{ token: RegistrarAssinadoRecebido, instance: RegistrarAssinadoRecebido },
	{ token: BaixarAssinado, instance: BaixarAssinado },
	{ token: RegistrarContratoAssinado, instance: RegistrarContratoAssinado },
	{ token: ListarProcessos, instance: ListarProcessos },
	{ token: ObterProcesso, instance: ObterProcesso },
	{ token: ListarPendencias, instance: ListarPendencias },
	{ token: ObterMeuFinanciamento, instance: ObterMeuFinanciamento },
]
/**
 * `PreAnaliseRepository` (task 106.5) entra junto, como no `documento/registry.ts`: a abertura do processo encerra a
 * pré-análise do cliente (`AbrirProcessoCaixa`, E-7), e quem monta o financiamento não precisa lembrar de montá-la.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		...PRE_ANALISE_REGISTRY.mock,
		{ token: ProcessoCaixaRepository, instance: MockProcessoCaixaRepository },
		{ token: SimulacaoRepository, instance: MockSimulacaoRepository },
		{ token: RetornoCaixaRepository, instance: MockRetornoCaixaRepository },
		{ token: LeitorDeSimulacaoCaixa, instance: MockLeitorDeSimulacaoCaixa },
		...usecases,
	],
	integration: [
		...PRE_ANALISE_REGISTRY.integration,
		{ token: ProcessoCaixaRepository, instance: DrizzleProcessoCaixaRepository },
		{ token: SimulacaoRepository, instance: DrizzleSimulacaoRepository },
		{ token: RetornoCaixaRepository, instance: DrizzleRetornoCaixaRepository },
		// O leitor não tem rede nem banco: o de verdade serve à integração também.
		{ token: LeitorDeSimulacaoCaixa, instance: UnpdfLeitorDeSimulacaoCaixa },
		...usecases,
	],
	real: [
		...PRE_ANALISE_REGISTRY.real,
		{ token: ProcessoCaixaRepository, instance: DrizzleProcessoCaixaRepository },
		{ token: SimulacaoRepository, instance: DrizzleSimulacaoRepository },
		{ token: RetornoCaixaRepository, instance: DrizzleRetornoCaixaRepository },
		// O leitor não tem rede nem banco: o de verdade serve à integração também.
		{ token: LeitorDeSimulacaoCaixa, instance: UnpdfLeitorDeSimulacaoCaixa },
		...usecases,
	],
}
