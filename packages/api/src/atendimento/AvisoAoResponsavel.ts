import type { Conversa } from '@atendimento/entities'
import { EstadoConversa } from '@atendimento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConversaRepository, InstagramMessenger } from '@atendimento/repositories'
import { layoutDoEmail } from '@shared/email'
import { origemDoHub } from '@shared/http/origemDoHub'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { emailDoAviso } from './emailDoAviso'

/** A caixa do Direct: nenhuma página oficial da Meta documenta link para uma conversa (Farol, 04/12). */
const DIRECT = 'https://www.instagram.com/direct/inbox/'
const UM_DIA_MS = 24 * 60 * 60 * 1000

/** O motivo da passagem: `pediu_pessoa` (a ferramenta `chamar_pessoa`), `vazia`, `teto` ou o motivo da falha da IA. */
const motivoEmTexto = (motivo: string): string => {
	if (motivo === 'pediu_pessoa')
		return 'A pessoa pediu para falar com alguém, ou a Duda não conseguiu resolver sozinha.'
	if (motivo === 'vazia') return 'A Duda não conseguiu responder, e a pessoa recebeu o texto fixo.'
	if (motivo === 'teto')
		return 'A conversa passou de 40 respostas da Duda em 24 h, e a pessoa recebeu o texto fixo.'
	return `A IA da Duda falhou (${motivo}), e a pessoa recebeu o texto fixo.`
}

/**
 * O e-mail ao Gabriel quando a Duda passa a conversa para uma pessoa (D-12, D-15): um por passagem, para o endereço de
 * `ATENDIMENTO_AVISO_PARA`. Nunca lança: o e-mail que falha vai ao log, e o `reenviarPendentes`, ao subir a API, manda de
 * novo o das últimas 24 h. A chave de idempotência é a da passagem (o Resend a guarda 24 h e não entrega duas vezes), e o
 * corpo não leva hora nenhuma, para sair igual nas duas vezes.
 */
@injectable()
export class AvisoAoResponsavel {
	private semEnderecoAvisado = false
	/** O e-mail que não responde não segura a rodada da conversa, que espera por ele na fila (Codex na #417). */
	protected prazoDoEmail = 10_000

	constructor(
		private readonly messenger: InstagramMessenger,
		private readonly conversas: ConversaRepository,
	) {}

	/** `true` se saiu (ou já tinha saído); `false` sem endereço ou com o provedor fora. */
	async avisar(conversa: Conversa, motivo: string): Promise<boolean> {
		const para = process.env.ATENDIMENTO_AVISO_PARA?.trim()
		if (!para) {
			if (!this.semEnderecoAvisado)
				console.error('[atendimento] ATENDIMENTO_AVISO_PARA vazio: o e-mail ao Gabriel não sai')
			this.semEnderecoAvisado = true
			return false
		}
		const perfil = await this.messenger.perfil(conversa.contato)
		const { nome, telefone } = conversa.qualificacao
		const noInstagram =
			perfil && [perfil.nome, perfil.username && `(@${perfil.username})`].filter(Boolean).join(' ')
		const lead = conversa.leadId
			? 'O lead está na fila do Gerente.'
			: !telefone
				? 'Sem lead: a pessoa não deu o WhatsApp. A conversa segue no Direct com você.'
				: 'Sem lead: a pessoa não disse o nome (D-28). A conversa segue no Direct com você.'
		const { html, texto } = layoutDoEmail({
			titulo: 'A Duda chamou você no Instagram',
			paragrafos: [motivoEmTexto(motivo), lead],
			lista: [nome && `Nome que a pessoa deu: ${nome}`, noInstagram && `No Instagram: ${noInstagram}`].filter(
				(linha): linha is string => Boolean(linha),
			),
			acao: { texto: 'Abrir o Direct', url: DIRECT },
			links: conversa.leadId
				? [{ texto: 'Ver a fila de leads', url: `${origemDoHub()}/dwhub/leads/lista` }]
				: [],
		})
		const desde = conversa.comPessoaDesde?.toISOString() ?? 'sem-hora'
		const envio = await tryCatchAsync(() =>
			emailDoAviso().enviar({
				para,
				assunto: 'A Duda chamou você no Instagram',
				html,
				texto,
				idempotencia: `atendimento/${conversa.id.value}/${desde}`,
				sinal: AbortSignal.timeout(this.prazoDoEmail),
			}),
		)
		if (!envio.error) return true
		// 409: a mesma chave com outro corpo (o @ veio numa vez e não na outra); a primeira já saiu
		if ((envio.error as { details?: { status?: number } }).details?.status === 409) return true
		console.error(`[atendimento] o e-mail ao Gabriel não saiu\n${erroParaOLog(envio.error)}`)
		return false
	}

	/** Ao subir a API: manda de novo o aviso das passagens das últimas 24 h que seguem em aberto. Devolve quantas. */
	async reenviarPendentes(agora = new Date()): Promise<number> {
		const passagens = await this.conversas.passagensDesde(new Date(agora.getTime() - UM_DIA_MS))
		let reenviadas = 0
		for (const { conversaId, desde, motivo } of passagens) {
			const conversa = await this.conversas.findById(conversaId)
			const emAberto =
				conversa?.estado === EstadoConversa.COM_PESSOA &&
				conversa.comPessoaDesde?.getTime() === desde.getTime()
			if (!conversa || !emAberto) continue
			await this.avisar(conversa, motivo)
			reenviadas += 1
		}
		return reenviadas
	}
}
