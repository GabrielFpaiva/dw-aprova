// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
import { EnvioResposta, type MotivoRecusa } from '@titular/enums'
import { injectable } from 'tsyringe-neo'
import { codigoDoErro } from './codigoDoErro'
import {
	ASSUNTO_DA_RESPOSTA,
	avisoDaValidade,
	MOTIVO_POR_EXTENSO,
	ROTULO_DO_LINK_PDF,
	ROTULO_DO_LINK_ZIP,
} from './textos'

export interface Resposta {
	para: string
	texto: string
	/** Só na recusa: o motivo vai por extenso na resposta, seguido do complemento (P.O., 6.2). */
	recusa?: { motivo: MotivoRecusa; complemento: string }
	/** Só na cópia dos dados: as URLs assinadas vão no e-mail e **nunca** no histórico do pedido. */
	links?: LinksDaCopia
}

export interface LinksDaCopia {
	pdf: string
	zip: string
	validoAte: Date
}

const VALIDO_ATE = new Intl.DateTimeFormat('pt-BR', {
	timeZone: 'America/Fortaleza',
	dateStyle: 'short',
	timeStyle: 'short',
})

/** Os dois links, abaixo do texto da resposta, e até quando valem. */
export function blocoDosLinks(links: LinksDaCopia): string {
	return [
		`<p><a href="${escaparHtml(links.pdf)}">${ROTULO_DO_LINK_PDF}</a><br>`,
		`<a href="${escaparHtml(links.zip)}">${ROTULO_DO_LINK_ZIP}</a></p>`,
		`<p>${escaparHtml(avisoDaValidade(VALIDO_ATE.format(links.validoAte)))}</p>`,
	].join('\n')
}

function escaparHtml(texto: string): string {
	return texto
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;')
}

/** Cada linha em branco separa um parágrafo; as quebras simples viram `<br>`. */
function paragrafos(texto: string): string {
	return texto
		.split(/\n\s*\n/)
		.map(bloco => `<p>${escaparHtml(bloco.trim()).replaceAll('\n', '<br>')}</p>`)
		.join('\n')
}

/**
 * Entrega a resposta ao titular por e-mail. É a primeira mensagem do Hub para um cliente: tudo o
 * mais vai para a equipe. O texto é o mesmo que fica anexado ao pedido, então o que o titular
 * recebe é o que o histórico mostra.
 *
 * **Nunca lança**: a resposta já está gravada quando isto roda, depois do commit. Falha, ou envio
 * sem resposta em `limiteDoEnvioMs`, vira `FALHOU` — e o administrador reenvia pela `A16`.
 */
@injectable()
export class RespostaAoTitular {
	limiteDoEnvioMs = 10_000

	constructor(private readonly email: EmailProvider) {}

	async enviar(resposta: Resposta): Promise<EnvioResposta.ENVIADO | EnvioResposta.FALHOU> {
		const motivo = resposta.recusa
			? `\n\n${MOTIVO_POR_EXTENSO[resposta.recusa.motivo]}. ${resposta.recusa.complemento}`
			: ''
		let relogio: ReturnType<typeof setTimeout> | undefined
		try {
			const esgotou = new Promise<never>((_, rejeitar) => {
				relogio = setTimeout(
					() => rejeitar(new Error(`envio sem resposta em ${this.limiteDoEnvioMs} ms`)),
					this.limiteDoEnvioMs,
				)
			})
			await Promise.race([
				this.email.enviar({
					para: resposta.para,
					assunto: ASSUNTO_DA_RESPOSTA,
					html: [paragrafos(`${resposta.texto}${motivo}`), resposta.links && blocoDosLinks(resposta.links)]
						.filter(Boolean)
						.join('\n'),
				}),
				esgotou,
			])
			return EnvioResposta.ENVIADO
		} catch (erro) {
			console.error('titular: falha no envio da resposta', { codigo: codigoDoErro(erro) })
			return EnvioResposta.FALHOU
		} finally {
			clearTimeout(relogio)
		}
	}
}
