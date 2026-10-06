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
	BaixarFormulario,
	BaixarPdfDaSimulacao,
	IniciarFormulario,
	IniciarPdfDaSimulacao,
	LerPdfDaSimulacao,
	LiberarFormulario,
	ListarPendencias,
	ListarProcessos,
	ObterMeuFinanciamento,
	ObterProcesso,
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
	{ token: RegistrarSimulacao, instance: RegistrarSimulacao },
	{ token: RegistrarEnvioACaixa, instance: RegistrarEnvioACaixa },
	{ token: AvancarEtapaBancaria, instance: AvancarEtapaBancaria },
	{ token: RegistrarRetorno, instance: RegistrarRetorno },
	{ token: ResolverPendencia, instance: ResolverPendencia },
	{ token: RegistrarAceiteDaSimulacao, instance: RegistrarAceiteDaSimulacao },
	{ token: IniciarFormulario, instance: IniciarFormulario },
	{ token: LiberarFormulario, instance: LiberarFormulario },
	{ token: BaixarFormulario, instance: BaixarFormulario },
	{ token: RegistrarEntrevistaDaRendaInformal, instance: RegistrarEntrevistaDaRendaInformal },
	{ token: RegistrarAssinadoRecebido, instance: RegistrarAssinadoRecebido },
	{ token: RegistrarContratoAssinado, instance: RegistrarContratoAssinado },
	{ token: ListarProcessos, instance: ListarProcessos },
	{ token: ObterProcesso, instance: ObterProcesso },
	{ token: ListarPendencias, instance: ListarPendencias },
	{ token: ObterMeuFinanciamento, instance: ObterMeuFinanciamento },
]
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: ProcessoCaixaRepository, instance: MockProcessoCaixaRepository },
		{ token: SimulacaoRepository, instance: MockSimulacaoRepository },
		{ token: RetornoCaixaRepository, instance: MockRetornoCaixaRepository },
		{ token: LeitorDeSimulacaoCaixa, instance: MockLeitorDeSimulacaoCaixa },
		...usecases,
	],
	integration: [
		{ token: ProcessoCaixaRepository, instance: DrizzleProcessoCaixaRepository },
		{ token: SimulacaoRepository, instance: DrizzleSimulacaoRepository },
		{ token: RetornoCaixaRepository, instance: DrizzleRetornoCaixaRepository },
		// O leitor não tem rede nem banco: o de verdade serve à integração também.
		{ token: LeitorDeSimulacaoCaixa, instance: UnpdfLeitorDeSimulacaoCaixa },
		...usecases,
	],
	real: [
		{ token: ProcessoCaixaRepository, instance: DrizzleProcessoCaixaRepository },
		{ token: SimulacaoRepository, instance: DrizzleSimulacaoRepository },
		{ token: RetornoCaixaRepository, instance: DrizzleRetornoCaixaRepository },
		// O leitor não tem rede nem banco: o de verdade serve à integração também.
		{ token: LeitorDeSimulacaoCaixa, instance: UnpdfLeitorDeSimulacaoCaixa },
		...usecases,
	],
}
