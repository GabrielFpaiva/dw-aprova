import { Papel, papelVigente } from '@shared/auth/Papel'
import type { EnvioDeEmail } from '@shared/email'
import { origemDoHub } from '@shared/http/origemDoHub'

function escaparHtml(texto: string): string {
	return texto
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;')
}

function linkNoHub(caminho: string): string {
	return `${origemDoHub()}${caminho}`
}

/** Para onde a notificação aponta: o `alvo` da regra, ou a entidade do evento. */
export interface AlvoDaNotificacao {
	entidade: string
	entidadeId: string
	clienteId: string | null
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
		// o envio do lead (task 63): o corretor aceita na B02, e o Gerente acompanha na A02 — as duas em /leads
		case 'lead':
			return gerenteOuCorretor ? '/dwhub/leads' : '/dwhub'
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
	const itens = listados.map(titulo => `<li>${escaparHtml(titulo)}</li>`).join('\n')
	const link = linkNoHub('/dwhub')
	return {
		para,
		assunto: 'DW Hub · Resumo do dia',
		html: `<p><strong>${titulos.length === 1 ? '1 notificação' : `${titulos.length} notificações`} desde o último resumo</strong></p>
<ul>
${itens}
</ul>
${restantes > 0 ? `<p>e mais ${restantes}.</p>\n` : ''}<p><a href="${escaparHtml(link)}">Abrir o DW Hub</a></p>`,
	}
}

/**
 * O e-mail de uma notificação leva só o título e o caminho para o Hub. Nome de cliente e texto da
 * Caixa não saem para o provedor nem para a caixa de entrada: quem abre o Hub vê o detalhe com a
 * permissão dele. O `caminho` sai de `caminhoNoHub`; sem ele, o início do Hub.
 */
export function emailDaNotificacao(para: string, titulo: string, caminho = '/dwhub'): EnvioDeEmail {
	const link = linkNoHub(caminho)
	return {
		para,
		assunto: `DW Hub · ${titulo}`,
		html: `<p><strong>${escaparHtml(titulo)}</strong></p>
<p>Você tem uma nova notificação no DW Hub.</p>
<p><a href="${escaparHtml(link)}">Abrir no DW Hub</a></p>`,
	}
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
	return {
		para,
		assunto: aviso.titulo,
		idempotencia: `lembrete-${lembreteId}`,
		html: `<p><strong>${escaparHtml(aviso.titulo)}</strong></p>
<p>${escaparHtml(aviso.corpo)}</p>${jaManda ? '' : `\n<p>${FALE_COM_O_CORRETOR}</p>`}`,
	}
}
