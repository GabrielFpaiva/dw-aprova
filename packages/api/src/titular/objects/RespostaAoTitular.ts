import { createHash } from 'node:crypto'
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
	/**
	 * O envio lógico: `titular/<pedido>/resposta` para a resposta e os reenvios dela. Junto com o
	 * resumo do conteúdo, vira a chave de idempotência — o reenvio da mesma resposta, depois de um
	 * envio que esgotou o tempo mas que o provedor aceitou tarde, não chega duas vezes ao titular.
	 */
	idDoEnvio: string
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

/** 16 caracteres do SHA-256: distingue conteúdos sem pôr o conteúdo (dado pessoal) na chave. */
function resumo(texto: string): string {
	return createHash('sha256').update(texto).digest('hex').slice(0, 16)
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
		const html = [paragrafos(`${resposta.texto}${motivo}`), resposta.links && blocoDosLinks(resposta.links)]
			.filter(Boolean)
			.join('\n')
		/**
		 * Esgotado o tempo, a requisição ao provedor é **cancelada**, e não deixada correndo: antes,
		 * ela podia ser aceita depois do `FALHOU`, e o reenvio do operador chegava em dobro (review do
		 * Codex no #74). A chave de idempotência cobre o que o cancelamento não alcança — o provedor
		 * que já tinha aceitado: o reenvio do mesmo conteúdo usa a mesma chave, e sai uma vez só.
		 * Conteúdo diferente (links assinados de novo, e-mail corrigido) gera chave diferente, para o
		 * Resend não recusar com 409 o que é, de fato, outro envio.
		 */
		const controle = new AbortController()
		let relogio: ReturnType<typeof setTimeout> | undefined
		try {
			const esgotou = new Promise<never>((_, rejeitar) => {
				relogio = setTimeout(() => {
					controle.abort()
					rejeitar(new Error(`envio sem resposta em ${this.limiteDoEnvioMs} ms`))
				}, this.limiteDoEnvioMs)
			})
			await Promise.race([
				this.email.enviar({
					para: resposta.para,
					assunto: ASSUNTO_DA_RESPOSTA,
					html,
					idempotencia: `${resposta.idDoEnvio}/${resumo(`${resposta.para}\n${html}`)}`,
					sinal: controle.signal,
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
