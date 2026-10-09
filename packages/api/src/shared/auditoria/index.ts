export { type AcaoAuditada, DADOS_POR_ACAO, type DadosDe, ehAcaoAuditada } from './acoes'
export { type EventoPendente, gravarEventos } from './gravar'
export {
	type EventoEmMemoria,
	eventosEmMemoria,
	limparEventosEmMemoria,
	transacaoEmMemoria,
} from './memoria'
export { ultimaAcaoEntre } from './ultimaAcao'
