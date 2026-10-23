import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import type { InstanceRegistry } from '@shared/types/Registry'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConcessoesDeAcesso } from '@solicitacao/repositories'
import {
	AcessoDocumentoRepository,
	ConcessoesDeAcessoAoDocumento,
	DocumentoPersonalizadoRepository,
	DocumentoRepository,
	DrizzleAcessoDocumentoRepository,
	DrizzleDocumentoPersonalizadoRepository,
	DrizzleDocumentoRepository,
	DrizzleEventoDocumentoRepository,
	DrizzleTrilhaDosDocumentos,
	EventoDocumentoRepository,
	MockAcessoDocumentoRepository,
	MockDocumentoPersonalizadoRepository,
	MockDocumentoRepository,
	MockEventoDocumentoRepository,
	TrilhaDosDocumentos,
} from './repositories'
import {
	AprovarDocumento,
	BaixarDocumento,
	CancelarPedidoDeDocumento,
	ConfirmarAnexo,
	ConfirmarDocumentoDoOnboarding,
	ConfirmarEnvioDaLeva,
	DevolverDocumento,
	EnviarDocumentoDoOnboarding,
	HistoricoDosDocumentos,
	IniciarAnexo,
	IniciarAnexoPersonalizado,
	IniciarEnvioDaLeva,
	ListarDevolvidosDoCorretor,
	ListarDocumentosDoCliente,
	ListarEventos,
	ListarMeusDocumentos,
	ListarParaRevisao,
	ObterDocumento,
	PedirDocumentoPersonalizado,
	PedirLiberacaoDeAcesso,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AprovarDocumento, instance: AprovarDocumento },
	{ token: BaixarDocumento, instance: BaixarDocumento },
	{ token: ConfirmarDocumentoDoOnboarding, instance: ConfirmarDocumentoDoOnboarding },
	{ token: ConfirmarAnexo, instance: ConfirmarAnexo },
	{ token: ConfirmarEnvioDaLeva, instance: ConfirmarEnvioDaLeva },
	{ token: DevolverDocumento, instance: DevolverDocumento },
	{ token: EnviarDocumentoDoOnboarding, instance: EnviarDocumentoDoOnboarding },
	{ token: HistoricoDosDocumentos, instance: HistoricoDosDocumentos },
	{ token: IniciarAnexo, instance: IniciarAnexo },
	{ token: IniciarAnexoPersonalizado, instance: IniciarAnexoPersonalizado },
	{ token: IniciarEnvioDaLeva, instance: IniciarEnvioDaLeva },
	{ token: ListarDevolvidosDoCorretor, instance: ListarDevolvidosDoCorretor },
	{ token: ListarDocumentosDoCliente, instance: ListarDocumentosDoCliente },
	{ token: ListarEventos, instance: ListarEventos },
	{ token: ListarMeusDocumentos, instance: ListarMeusDocumentos },
	{ token: ListarParaRevisao, instance: ListarParaRevisao },
	{ token: ObterDocumento, instance: ObterDocumento },
	{ token: PedirDocumentoPersonalizado, instance: PedirDocumentoPersonalizado },
	{ token: CancelarPedidoDeDocumento, instance: CancelarPedidoDeDocumento },
	{ token: PedirLiberacaoDeAcesso, instance: PedirLiberacaoDeAcesso },
]

/**
 * Só os tokens deste módulo. `NegociacaoRepository` vem do registry de negociação,
 * `ClienteRepository` do registry de cliente, `UsuarioRepository` do registry de equipe
 * (o nome de quem baixou, para `BaixarDocumento` carimbar), `JornadaRepository` do registry
 * de jornada (para `EnviarDocumentoDoOnboarding` alimentar o contador) e `DocumentoStorage`
 * e `Carimbador` do `SHARED_REGISTRY` — no teste, passando todos ao `TestBed`; em produção,
 * pelo `src/index.ts`.
 */
/**
 * `ConcessoesDeAcesso` é o token de `solicitacao` (a inversão descrita em
 * `solicitacao/repositories/ConcessoesDeAcesso.ts`): a mesma implementação nos três
 * ambientes, porque ela só delega para `AcessoDocumentoRepository`, que já varia por
 * ambiente logo acima.
 */
/**
 * `PreAnaliseRepository` (task 106.5) entra junto: todo usecase que pergunta o alcance (`carregarNoAlcance`) lê a
 * pré-análise do cliente, e quem monta o módulo de documento não precisa lembrar de montar o de pré-análise. É a
 * mesma implementação do registry de pré-análise; registrar os dois só repete a mesma entrada.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		...PRE_ANALISE_REGISTRY.mock,
		{ token: DocumentoRepository, instance: MockDocumentoRepository },
		{ token: DocumentoPersonalizadoRepository, instance: MockDocumentoPersonalizadoRepository },
		{ token: EventoDocumentoRepository, instance: MockEventoDocumentoRepository },
		{ token: AcessoDocumentoRepository, instance: MockAcessoDocumentoRepository },
		{ token: ConcessoesDeAcesso, instance: ConcessoesDeAcessoAoDocumento },
		// Leitura da auditoria, que só existe no Postgres: Drizzle nos três modos, como `LeiturasDoHub`.
		{ token: TrilhaDosDocumentos, instance: DrizzleTrilhaDosDocumentos },
		...usecases,
	],
	integration: [
		...PRE_ANALISE_REGISTRY.integration,
		{ token: DocumentoRepository, instance: DrizzleDocumentoRepository },
		{ token: DocumentoPersonalizadoRepository, instance: DrizzleDocumentoPersonalizadoRepository },
		{ token: EventoDocumentoRepository, instance: DrizzleEventoDocumentoRepository },
		{ token: AcessoDocumentoRepository, instance: DrizzleAcessoDocumentoRepository },
		{ token: ConcessoesDeAcesso, instance: ConcessoesDeAcessoAoDocumento },
		// Leitura da auditoria, que só existe no Postgres: Drizzle nos três modos, como `LeiturasDoHub`.
		{ token: TrilhaDosDocumentos, instance: DrizzleTrilhaDosDocumentos },
		...usecases,
	],
	real: [
		...PRE_ANALISE_REGISTRY.real,
		{ token: DocumentoRepository, instance: DrizzleDocumentoRepository },
		{ token: DocumentoPersonalizadoRepository, instance: DrizzleDocumentoPersonalizadoRepository },
		{ token: EventoDocumentoRepository, instance: DrizzleEventoDocumentoRepository },
		{ token: AcessoDocumentoRepository, instance: DrizzleAcessoDocumentoRepository },
		{ token: ConcessoesDeAcesso, instance: ConcessoesDeAcessoAoDocumento },
		// Leitura da auditoria, que só existe no Postgres: Drizzle nos três modos, como `LeiturasDoHub`.
		{ token: TrilhaDosDocumentos, instance: DrizzleTrilhaDosDocumentos },
		...usecases,
	],
}
