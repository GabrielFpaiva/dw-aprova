import { ErroDaApi } from './api'
import { mensagemDaAcao } from './falhas'

/**
 * Os textos das ações da fila de leads (B02 e B03), pelos códigos que as rotas `/leads/:id/…`
 * mapeiam (`packages/api/src/lead/handlers/internal.ts`). Antes, só a falta de jornada tinha texto: o
 * resto caía no "Tente de novo", inclusive o lead que já tinha mudado de situação, que falha igual.
 */
const MUDOU = 'Este lead mudou de situação. Atualize a página.'
const SAIU = 'Este lead não está mais na sua fila. Atualize a página.'

const DA_LIBERACAO: Record<string, string> = {
	// sem jornada a destravar (review da #183): o lead vivo não segura mais a negociação (task 60)
	NADA_A_LIBERAR: 'Este cliente não tem bloqueio a liberar. Atualize a página.',
	// A liberação da API nova não devolve mais este código (virou `NADA_A_LIBERAR`); fica para a de antes.
	JORNADA_NAO_ENCONTRADA: 'Este lead está sem jornada no app. Avise o Gerente antes de liberar.',
	// a jornada não está bloqueada: sem o Serasa (task 58), o cliente segue no app e não precisa de lead.
	// A liberação da API nova não devolve mais este código; fica para a de antes, na janela do deploy.
	JORNADA_NAO_BLOQUEADA: 'Este cliente já seguiu no app e não precisa de lead. Atualize a página.',
	MOTIVO_OBRIGATORIO: 'Escreva o motivo da liberação.',
	TRANSICAO_INVALIDA: MUDOU,
	LEAD_NAO_ENCONTRADO: SAIU,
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
