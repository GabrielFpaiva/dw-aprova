import { Papel, papelVigente } from '@shared/auth/Papel'
import { type EnvioDeEmail, layoutDoEmail } from '@shared/email'
import { origemDoHub } from '@shared/http/origemDoHub'

function linkNoHub(caminho: string): string {
	return `${origemDoHub()}${caminho}`
}

/** Para onde a notificação aponta: o `alvo` da regra, ou a entidade do evento. */
export interface AlvoDaNotificacao {
	entidade: string
	entidadeId: string
	clienteId: string | null
	/** O tipo, para o alvo que leva a telas diferentes conforme o aviso (o envio do lead, na `lead`; a pausa da distribuição, na `usuario`). */
	tipo?: string
}

/**
 * A tela do Hub que mostra a entidade da notificação a quem a recebe, ou o início do Hub. Não há
 * central de notificações (a `G02` não nasceu): o link ia a `/dwhub/notificacoes`, que dá 404
 * (anexo B, item 7). Cada caminho daqui existe em `packages/site/app/dwhub` e abre para o papel
 * listado — o `ExigePapel` da página manda os outros embora, então o papel entra na conta.
 */
export function caminhoNoHub(alvo: AlvoDaNotificacao, gravado: Papel | 'DONO'): string {
	// Task 59: a linha do Gerente ainda `DONO` (antes da 0048) leva o link do Gerente.
	const papel = papelVigente(gravado) ?? gravado
	const gerenteOuCorretor = papel === Papel.GERENTE || papel === Papel.CORRETOR
	switch (alvo.entidade) {
		case 'negociacao':
			return gerenteOuCorretor ? `/dwhub/negociacoes/${alvo.entidadeId}` : '/dwhub'
		case 'cliente':
			return gerenteOuCorretor ? `/dwhub/clientes/${alvo.entidadeId}` : '/dwhub'
		// o envio do lead (task 63): o corretor aceita na B02, e a Gerente acompanha na Lista (`/leads` dela é a esteira).
		// O aviso do envio abre a folha daquele lead no celular (task 130.7). Vai também à Gerente: ela recebe no modo
		// corretor, e o papel gravado não diz o modo; a Lista leva o `lead` ao modo corretor, e fora dele o ignora
		case 'lead':
			if (papel === Papel.GERENTE)
				return alvo.tipo === 'LEAD_ENVIADO'
					? `/dwhub/leads/lista?lead=${alvo.entidadeId}`
					: '/dwhub/leads/lista'
			if (papel !== Papel.CORRETOR) return '/dwhub'
			return alvo.tipo === 'LEAD_ENVIADO' ? `/dwhub/leads?lead=${alvo.entidadeId}` : '/dwhub/leads'
		case 'conversa':
			return papel === Papel.GERENTE ? '/dwhub/leads/duda' : '/dwhub'
		case 'processo_caixa':
			return papel === Papel.CORRESPONDENTE ? `/dwhub/financiamentos/${alvo.entidadeId}` : '/dwhub'
		case 'follow_up':
			return gerenteOuCorretor ? '/dwhub/follow-ups' : '/dwhub'
		case 'documento':
			if (papel === Papel.CORRESPONDENTE) return `/dwhub/documentos/${alvo.entidadeId}`
			if (papel === Papel.CORRETOR && alvo.clienteId) return `/dwhub/clientes/${alvo.clienteId}/documentos`
			// a Gerente dona da carteira (task 118): a lista de documentos é só do corretor; a ficha abre para ela
			if (papel === Papel.GERENTE && alvo.clienteId) return `/dwhub/clientes/${alvo.clienteId}`
			return '/dwhub'
		// quem recebeu a carteira ou os processos de outra pessoa (task 98): a lista dele
		case 'usuario':
			// a pausa da distribuição automática (21/12): o selo da barra está em toda tela; a lista de leads é onde o envio chega
			if (alvo.tipo === 'DISTRIBUICAO_PAUSADA') return gerenteOuCorretor ? '/dwhub/leads' : '/dwhub'
			if (papel === Papel.CORRETOR) return '/dwhub/clientes'
			return papel === Papel.CORRESPONDENTE ? '/dwhub/financiamentos' : '/dwhub'
		case 'financeiro':
			// A fila de quem registra (task 69); corretor e correspondente leem o painel pela negociação.
			return papel === Papel.GERENTE || papel === Papel.FINANCEIRO ? '/dwhub/financeiro' : '/dwhub'
		default:
			return '/dwhub'
	}
}

/** Quantos títulos o resumo lista; o resto vira "e mais N". */
export const TITULOS_NO_RESUMO = 20

/**
 * O resumo das 8 h, para quem escolheu `RESUMO_DIARIO` na `G04`. Só os títulos, como o e-mail de
 * cada notificação: nome de cliente não sai por e-mail.
 */
export function emailDoResumo(para: string, titulos: readonly string[]): EnvioDeEmail {
	const listados = titulos.slice(0, TITULOS_NO_RESUMO)
	const restantes = titulos.length - listados.length
	const { html, texto } = layoutDoEmail({
		titulo: `${titulos.length === 1 ? '1 notificação' : `${titulos.length} notificações`} desde o último resumo`,
		paragrafos: [],
		lista: restantes > 0 ? [...listados, `e mais ${restantes}.`] : listados,
		acao: { texto: 'Abrir no DW Hub', url: linkNoHub('/dwhub') },
	})
	return { para, assunto: 'DW Hub · Resumo do dia', html, texto }
}

/**
 * O e-mail de uma notificação leva só o título e o caminho para o Hub. Nome de cliente e texto da
 * Caixa não saem para o provedor nem para a caixa de entrada: quem abre o Hub vê o detalhe com a
 * permissão dele. O `caminho` sai de `caminhoNoHub`; sem ele, o início do Hub.
 */
export function emailDaNotificacao(para: string, titulo: string, caminho = '/dwhub'): EnvioDeEmail {
	const { html, texto } = layoutDoEmail({
		titulo,
		paragrafos: ['Você tem uma nova notificação no DW Hub.'],
		acao: { texto: 'Abrir no DW Hub', url: linkNoHub(caminho) },
	})
	return { para, assunto: `DW Hub · ${titulo}`, html, texto }
}

const FALE_COM_O_CORRETOR = 'Qualquer dúvida, fale com seu corretor.'

/**
 * O aviso de visita por e-mail, para o cliente que não recebeu push. Fala com o cliente, não com a
 * equipe: o mesmo título e o mesmo texto do push. Sem botão e sem link, porque o app ainda pode estar
 * fechado (`APP_DO_CLIENTE_ABERTO`) e um link daria numa tela que não abre. A chave de idempotência é
 * a do lembrete: a rotina que repete depois de o e-mail sair não manda outro.
 */
export function emailDoLembrete(
	para: string,
	aviso: { titulo: string; corpo: string },
	lembreteId: string,
): EnvioDeEmail {
	const jaManda = /fale com seu corretor/i.test(aviso.corpo)
	const { html, texto } = layoutDoEmail({
		titulo: aviso.titulo,
		paragrafos: jaManda ? [aviso.corpo] : [aviso.corpo, FALE_COM_O_CORRETOR],
	})
	return { para, assunto: aviso.titulo, idempotencia: `lembrete-${lembreteId}`, html, texto }
}
