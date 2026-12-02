import { escaparHtml } from './escaparHtml'

/**
 * A logo de todo e-mail: o PNG que o site já publica, pela origem fixa (D-9 da task 119). Fixa porque o `HUB_URL` pode
 * faltar no ambiente, e um `localhost` quebraria a imagem em todo e-mail.
 */
export const LOGO_DO_EMAIL = 'https://www.dwimoveisjp.com.br/brand/dw-imoveis-horizontal-branco.png'

const RODAPE = 'DW Imóveis · CRECI-PB 2067-J'

const VERDE = '#1e9e5a'
const NAVY = '#12284c'
const BEGE = '#f4f1ec'
const TEXTO = '#14213a'
const FONTE = 'font-family:Arial,Helvetica,sans-serif'

/** O app do cliente publicado (decisão do P.O. na task 119): o botão "Abrir o app" quando o `APP_URL` falta. */
export const URL_PADRAO_DO_APP = 'https://dw-aprova-app.vercel.app'

/**
 * O endereço do app do cliente, para o botão "Abrir o app": o `APP_URL` quando é `http(s)://`, e o
 * `URL_PADRAO_DO_APP` quando a variável falta ou está vazia (nunca um link para `localhost`, D-8). Valor preenchido sem
 * `http(s)://` é configuração errada: `null`, o e-mail sai sem o botão em vez de apontar para o endereço errado.
 */
export function urlDoApp(): string | null {
	const valor = process.env.APP_URL?.trim()
	if (!valor) return URL_PADRAO_DO_APP
	return /^https?:\/\//i.test(valor) ? valor : null
}

export interface LinkDoEmail {
	readonly texto: string
	readonly url: string
}

export interface ConteudoDoEmail {
	readonly titulo: string
	readonly paragrafos: readonly string[]
	readonly lista?: readonly string[]
	readonly acao?: LinkDoEmail
	readonly links?: readonly LinkDoEmail[]
	readonly codigo?: string
}

/** Só `http(s)` vira link: outro esquema (`javascript:`, `data:`) ou caminho relativo some do e-mail. */
function linkSeguro(link: LinkDoEmail | undefined): link is LinkDoEmail {
	return link !== undefined && /^https?:\/\//i.test(link.url)
}

function htmlDoEmail(conteudo: ConteudoDoEmail, acao: LinkDoEmail | undefined, links: LinkDoEmail[]): string {
	const linhas: string[] = [
		`<h1 style="margin:0 0 16px;${FONTE};font-size:22px;line-height:1.3;color:${NAVY}">${escaparHtml(conteudo.titulo)}</h1>`,
		...conteudo.paragrafos.map(
			p =>
				`<p style="margin:0 0 16px;${FONTE};font-size:16px;line-height:1.5;color:${TEXTO}">${escaparHtml(p)}</p>`,
		),
	]

	if (conteudo.lista?.length) {
		const itens = conteudo.lista.map(item => `<li style="margin:0 0 8px">${escaparHtml(item)}</li>`).join('')
		linhas.push(
			`<ul style="margin:0 0 16px;padding:0 0 0 20px;${FONTE};font-size:16px;line-height:1.5;color:${TEXTO}">${itens}</ul>`,
		)
	}

	if (conteudo.codigo !== undefined) {
		// o fundo numa célula, como o do botão: o Outlook do Windows ignora o fundo de um <p>
		linhas.push(
			`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr><td bgcolor="${BEGE}" style="padding:16px;background:${BEGE};border-radius:8px;text-align:center;${FONTE};font-size:32px;font-weight:bold;letter-spacing:8px;color:${NAVY}">${escaparHtml(conteudo.codigo)}</td></tr></table>`,
		)
	}

	if (acao) {
		// o botão é uma célula: o Outlook do Windows (motor do Word) ignora padding e fundo num <a> inline
		linhas.push(
			`<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr><td bgcolor="${VERDE}" style="background:${VERDE};border-radius:8px;padding:14px 24px"><a href="${escaparHtml(acao.url)}" style="${FONTE};font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none">${escaparHtml(acao.texto)}</a></td></tr></table>`,
		)
	}

	for (const link of links) {
		linhas.push(
			`<p style="margin:0 0 12px;${FONTE};font-size:16px;line-height:1.5"><a href="${escaparHtml(link.url)}" style="color:${VERDE}">${escaparHtml(link.texto)}</a></p>`,
		)
	}

	return [
		`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BEGE}" style="background:${BEGE}">`,
		'<tr><td align="center" style="padding:24px 12px">',
		// o Outlook do Windows ignora o max-width: sem o atributo, o cartão ocupa a janela inteira
		`<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px">`,
		`<tr><td bgcolor="${NAVY}" style="padding:24px 32px;background:${NAVY};border-bottom:4px solid ${VERDE};border-radius:12px 12px 0 0">`,
		`<img src="${LOGO_DO_EMAIL}" alt="DW Imóveis" width="200" height="52" style="display:block;border:0;color:#ffffff;${FONTE};font-size:14px">`,
		'</td></tr>',
		'<tr><td style="padding:32px">',
		...linhas,
		'</td></tr>',
		`<tr><td style="padding:16px 32px;border-top:1px solid ${BEGE};${FONTE};font-size:12px;color:${TEXTO}">${escaparHtml(RODAPE)}</td></tr>`,
		'</table>',
		'</td></tr>',
		'</table>',
	].join('\n')
}

function textoDoEmail(
	conteudo: ConteudoDoEmail,
	acao: LinkDoEmail | undefined,
	links: LinkDoEmail[],
): string {
	const blocos: string[] = [conteudo.titulo, ...conteudo.paragrafos]

	if (conteudo.lista?.length) blocos.push(conteudo.lista.map(item => `- ${item}`).join('\n'))
	if (conteudo.codigo !== undefined) blocos.push(conteudo.codigo)
	if (acao) blocos.push(`${acao.texto}: ${acao.url}`)
	if (links.length) blocos.push(links.map(link => `${link.texto}: ${link.url}`).join('\n'))
	blocos.push(`--\n${RODAPE}`)

	return blocos.join('\n\n')
}

/**
 * O layout único dos e-mails da DW: logo, cores da marca, botão de ação e rodapé com o CRECI. Todo texto e toda URL
 * entram escapados; link só com `http(s)`. Devolve o HTML e a mesma mensagem em texto puro, com cada URL por extenso.
 */
export function layoutDoEmail(conteudo: ConteudoDoEmail): { html: string; texto: string } {
	const acao = linkSeguro(conteudo.acao) ? conteudo.acao : undefined
	const links = (conteudo.links ?? []).filter(linkSeguro)

	return { html: htmlDoEmail(conteudo, acao, links), texto: textoDoEmail(conteudo, acao, links) }
}
