import type { EnvioDeEmail } from '@shared/email'

function escaparHtml(texto: string): string {
	return texto
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;')
}

/**
 * O e-mail de uma notificação leva só o título e o caminho para o Hub. Nome de cliente e texto da
 * Caixa não saem para o provedor nem para a caixa de entrada: quem abre o Hub vê o detalhe com a
 * permissão dele. A rota `/dwhub/notificacoes` nasce com a tela `G02`.
 */
export function emailDaNotificacao(para: string, titulo: string): EnvioDeEmail {
	const link = `${process.env.HUB_URL ?? 'http://localhost:3000'}/dwhub/notificacoes`
	return {
		para,
		assunto: `DW Aprova · ${titulo}`,
		html: `<p><strong>${escaparHtml(titulo)}</strong></p>
<p>Você tem uma nova notificação no DW Aprova.</p>
<p><a href="${escaparHtml(link)}">Abrir a central de notificações</a></p>`,
	}
}
