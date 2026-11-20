import type { InstanceRegistry } from '@shared/types/Registry'
import { MockMontadorDaCopia, MontadorDaCopia, PdfLibMontadorDaCopia, RespostaAoTitular } from './objects'
import {
	DrizzleLeiturasDaCopia,
	DrizzlePedidoDoTitularRepository,
	LeiturasDaCopia,
	MockPedidoDoTitularRepository,
	PedidoDoTitularRepository,
} from './repositories'
import {
	ComentarPedido,
	ConfirmarIdentidade,
	CorrigirDados,
	ExpirarCopiaDoTitular,
	GerarCopiaDosDados,
	IniciarAnalise,
	ObterMeuPedidoDeEliminacao,
	PausarPedido,
	PedirEliminacaoDaConta,
	RecusarPedido,
	ReenviarLinkDaCopia,
	ReenviarResposta,
	RegistrarLinkCopiado,
	RegistrarPedido,
	ResponderPedido,
	RetomarPedido,
	VarrerCopiasOrfas,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: RespostaAoTitular, instance: RespostaAoTitular },
	// A leitura da cópia é a consulta: Drizzle nos três modos, como `LeiturasDoHub`.
	{ token: LeiturasDaCopia, instance: DrizzleLeiturasDaCopia },
	{ token: RegistrarPedido, instance: RegistrarPedido },
	{ token: ConfirmarIdentidade, instance: ConfirmarIdentidade },
	{ token: IniciarAnalise, instance: IniciarAnalise },
	{ token: PausarPedido, instance: PausarPedido },
	{ token: PedirEliminacaoDaConta, instance: PedirEliminacaoDaConta },
	{ token: ObterMeuPedidoDeEliminacao, instance: ObterMeuPedidoDeEliminacao },
	{ token: RetomarPedido, instance: RetomarPedido },
	{ token: ComentarPedido, instance: ComentarPedido },
	{ token: CorrigirDados, instance: CorrigirDados },
	{ token: ResponderPedido, instance: ResponderPedido },
	{ token: RecusarPedido, instance: RecusarPedido },
	{ token: ReenviarResposta, instance: ReenviarResposta },
	{ token: GerarCopiaDosDados, instance: GerarCopiaDosDados },
	{ token: ReenviarLinkDaCopia, instance: ReenviarLinkDaCopia },
	{ token: RegistrarLinkCopiado, instance: RegistrarLinkCopiado },
	{ token: ExpirarCopiaDoTitular, instance: ExpirarCopiaDoTitular },
	{ token: VarrerCopiasOrfas, instance: VarrerCopiasOrfas },
]

/** Só os tokens deste módulo; cliente, negociação e e-mail vêm dos registries de origem. */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: PedidoDoTitularRepository, instance: MockPedidoDoTitularRepository },
		{ token: MontadorDaCopia, instance: MockMontadorDaCopia },
		...usecases,
	],
	integration: [
		{ token: PedidoDoTitularRepository, instance: DrizzlePedidoDoTitularRepository },
		{ token: MontadorDaCopia, instance: PdfLibMontadorDaCopia },
		...usecases,
	],
	real: [
		{ token: PedidoDoTitularRepository, instance: DrizzlePedidoDoTitularRepository },
		{ token: MontadorDaCopia, instance: PdfLibMontadorDaCopia },
		...usecases,
	],
}
