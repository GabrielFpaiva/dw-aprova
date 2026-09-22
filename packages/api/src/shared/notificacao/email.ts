import type { EnvioDeEmail } from '@shared/email'

function escaparHtml(texto: string): string {
	return texto
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;')
}

function linkDaCentral(): string {
	return `${process.env.HUB_URL ?? 'http://localhost:3000'}/dwhub/notificacoes`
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
	const link = linkDaCentral()
	return {
		para,
		assunto: 'DW Aprova · Resumo do dia',
		html: `<p><strong>${titulos.length === 1 ? '1 notificação' : `${titulos.length} notificações`} desde o último resumo</strong></p>
<ul>
${itens}
</ul>
${restantes > 0 ? `<p>e mais ${restantes}.</p>\n` : ''}<p><a href="${escaparHtml(link)}">Abrir a central de notificações</a></p>`,
	}
}

/**
 * O e-mail de uma notificação leva só o título e o caminho para o Hub. Nome de cliente e texto da
 * Caixa não saem para o provedor nem para a caixa de entrada: quem abre o Hub vê o detalhe com a
 * permissão dele. A rota `/dwhub/notificacoes` nasce com a tela `G02`.
 */
export function emailDaNotificacao(para: string, titulo: string): EnvioDeEmail {
	const link = linkDaCentral()
	return {
		para,
		assunto: `DW Aprova · ${titulo}`,
		html: `<p><strong>${escaparHtml(titulo)}</strong></p>
<p>Você tem uma nova notificação no DW Aprova.</p>
<p><a href="${escaparHtml(link)}">Abrir a central de notificações</a></p>`,
	}
}
