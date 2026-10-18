import { aAcaoPodeTerAcontecido, ErroDaApi } from './api'
import { mensagemDaAcao } from './falhas'

/**
 * Os textos das ações da fila de leads (B02 e B03), pelos códigos que as rotas `/leads/:id/…`
 * mapeiam (`packages/api/src/lead/handlers/internal.ts`). Antes, só a falta de jornada tinha texto: o
 * resto caía no "Tente de novo", inclusive o lead que já tinha mudado de situação, que falha igual.
 */
const MUDOU = 'Este lead mudou de situação. Atualize a página.'
const SAIU = 'Este lead não está mais na sua fila. Atualize a página.'

/**
 * As recusas da liberação que dizem que a linha da B02 estava velha: a tela relê a fila, fecha a B03 e
 * mostra o texto sobre a lista relida (re-review da #183; revisar-pr, "a tela relê na recusa"). Por isso
 * os textos delas não mandam atualizar a página.
 */
const LINHA_VELHA: ReadonlySet<string> = new Set([
	'NADA_A_LIBERAR',
	'JORNADA_NAO_BLOQUEADA',
	'TRANSICAO_INVALIDA',
	'LEAD_NAO_ENCONTRADO',
])

/**
 * Inclui a falha depois do commit (`aAcaoPodeTerAcontecido`): a liberação pode já estar gravada, e o diálogo
 * aberto oferecia repetir (re-review da PR B, task 101). O texto dela vem do `textoGeralDaAcao`.
 */
export const liberacaoComLinhaVelha = (erro: unknown): boolean =>
	(erro instanceof ErroDaApi && !!erro.codigo && LINHA_VELHA.has(erro.codigo)) || aAcaoPodeTerAcontecido(erro)

const DA_LIBERACAO: Record<string, string> = {
	// sem jornada a destravar (review da #183): o lead vivo não segura mais a negociação (task 60)
	NADA_A_LIBERAR: 'Este cliente não tem bloqueio a liberar.',
	// A liberação da API nova não devolve mais este código (virou `NADA_A_LIBERAR`); fica para a de antes.
	JORNADA_NAO_ENCONTRADA: 'Este lead está sem jornada no app. Avise o Gerente antes de liberar.',
	// a jornada não está bloqueada: sem o Serasa (task 58), o cliente segue no app e não precisa de lead.
	// A liberação da API nova não devolve mais este código; fica para a de antes, na janela do deploy.
	JORNADA_NAO_BLOQUEADA: 'Este cliente já seguiu no app e não precisa de lead.',
	MOTIVO_OBRIGATORIO: 'Escreva o motivo da liberação.',
	TRANSICAO_INVALIDA: 'Este lead mudou de situação.',
	LEAD_NAO_ENCONTRADO: 'Este lead não está mais na sua fila.',
}

const DO_CONTATO: Record<string, string> = {
	LIBERACAO_EXIGE_MOTIVO: 'Para liberar o lead, use "Liberar" e escreva o motivo.',
	TRANSICAO_INVALIDA: MUDOU,
	LEAD_NAO_ENCONTRADO: SAIU,
}

function pelo(mapa: Record<string, string>, generica: string) {
	return (erro: unknown) =>
		mensagemDaAcao(erro, e => (e instanceof ErroDaApi && e.codigo ? (mapa[e.codigo] ?? generica) : generica))
}

export const mensagemDaLiberacao = pelo(DA_LIBERACAO, 'Não foi possível liberar agora. Tente de novo.')
export const mensagemDoContato = pelo(DO_CONTATO, 'Não foi possível registrar o contato. Tente de novo.')

/**
 * O "Encerrar" da B02 (task 101, item 3): as duas recusas dizem que a linha estava velha, e a tela relê,
 * fecha o diálogo e mostra o texto sobre a lista relida (padrão do `confirmarOutro` da B05, PR A).
 */
const DO_ENCERRAMENTO: Record<string, string> = {
	TRANSICAO_INVALIDA: 'Este lead mudou de situação. A lista foi atualizada.',
	LEAD_NAO_ENCONTRADO: 'Este lead não está mais na sua fila. A lista foi atualizada.',
}

export const encerramentoComLinhaVelha = (erro: unknown): boolean =>
	erro instanceof ErroDaApi && !!erro.codigo && Object.hasOwn(DO_ENCERRAMENTO, erro.codigo)

/**
 * O que fecha a B03.1 e relê a fila: a recusa de linha velha e a falha depois do commit
 * (`aAcaoPodeTerAcontecido`), em que o lead pode já ter sido encerrado e o diálogo aberto oferecia repetir
 * (revisão da PR B, task 101). O texto da segunda vem do `textoGeralDaAcao`.
 */
export const encerramentoFechaODialogo = (erro: unknown): boolean =>
	encerramentoComLinhaVelha(erro) || aAcaoPodeTerAcontecido(erro)

const doEncerramento = pelo(DO_ENCERRAMENTO, 'Não foi possível encerrar o lead. Tente de novo.')

const FRASE_DA_RELEITURA = 'A lista foi atualizada.'
const FRASE_SEM_RELEITURA = 'Atualize a página para ver a situação de agora.'

/**
 * O texto da recusa do "Encerrar". "A lista foi atualizada." só vale se a releitura deu certo
 * (`recarregarComResultado`): com ela caída, a tela ainda mostra a linha velha e a frase manda atualizar
 * a página (#226). O `pelo` começa por `textoGeralDaAcao`, cujos textos não têm a frase.
 */
export function mensagemDoEncerramentoDoLead(erro: unknown, relida = true): string {
	const texto = doEncerramento(erro)
	return relida ? texto : texto.replace(FRASE_DA_RELEITURA, FRASE_SEM_RELEITURA)
}
