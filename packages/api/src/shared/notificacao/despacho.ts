import type { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { dispositivoDaEquipe, notificacao, usuario } from '@shared/db/drizzle/schema'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
import { erroParaOLog } from '@shared/log/erroParaOLog'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PushProvider } from '@shared/push'
import { comLimite } from '@shared/utils/comLimite'
import { and, asc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { caminhoNoHub, emailDaNotificacao, emailDoResumo } from './email'

/** O que o e-mail de uma notificação lê da linha: o título, a quem vai e para onde o link leva. */
const LINHA_DO_EMAIL = {
	id: notificacao.id,
	titulo: notificacao.titulo,
	para: usuario.email,
	papel: usuario.papel,
	entidade: notificacao.entidade,
	entidadeId: notificacao.entidadeId,
	clienteId: notificacao.clienteId,
	destinatarioId: notificacao.destinatarioId,
	tipo: notificacao.tipo,
}

type LinhaDoEmail = {
	id: string
	titulo: string
	para: string
	papel: string
	destinatarioId: string
} & Parameters<typeof caminhoNoHub>[0]

/** O despacho da própria requisição tem esse tempo para terminar antes de o reenvio assumir. */
const PENDENTE_ESQUECIDO_MS = 5 * 60_000
const INTERVALO_ENTRE_TENTATIVAS_MS = 15 * 60_000
const MAXIMO_DE_TENTATIVAS = 3

/**
 * Envia o e-mail das notificações `PENDENTE`, depois do commit da ação que as criou.
 *
 * Relê as linhas pelo id com `email = 'PENDENTE'`: id de transação desfeita não existe mais e é
 * ignorado sozinho. **Nunca lança** — e-mail é efeito externo, e a ação já está gravada; erro vira
 * `FALHOU`, e a linha fica para a rotina da parte 3 reenviar.
 *
 * A requisição espera o despacho, então ele tem teto: os envios saem em paralelo, e cada um tem
 * `limiteDoEnvioMs` para responder (o `fetch` do Resend não tem timeout próprio). Envio que estoura
 * o limite vira `FALHOU` — mas pode ter chegado ao Resend mesmo assim, e um reenvio da parte 3
 * duplicaria esse e-mail.
 */
@injectable()
export class DespachoDeNotificacoes {
	limiteDoEnvioMs = 10_000

	/**
	 * `pushProvider` é opcional só para os testes de e-mail, que montam o despacho com um argumento; o
	 * container sempre o injeta (o `SHARED_REGISTRY` tem o `PushProvider` nos três modos, e em produção sem
	 * `FCM_SERVICE_ACCOUNT` é o `PushNaoConfigurado`, que falha o envio e cai no `catch` do push).
	 */
	constructor(
		private readonly emailProvider: EmailProvider,
		private readonly pushProvider?: PushProvider,
	) {}

	async despachar(ids: readonly string[]): Promise<void> {
		if (ids.length === 0) return
		try {
			const linhas = await db
				.select(LINHA_DO_EMAIL)
				.from(notificacao)
				.innerJoin(usuario, eq(usuario.id, notificacao.destinatarioId))
				.where(and(inArray(notificacao.id, [...ids]), eq(notificacao.email, 'PENDENTE')))

			// Só o disparo imediato empurra: `email = 'PENDENTE'` já deixou de fora o tipo que o usuário desligou
			// na G04 (`DESLIGADO`) e quem escolheu o resumo diário (`AGUARDANDO_RESUMO`), e o reenvio não passa por aqui.
			await Promise.all(linhas.flatMap(linha => [this.enviar(linha, 'PENDENTE'), this.enviarPush(linha)]))
		} catch (erro) {
			console.error('notificacao: falha no despacho', { ids, erro: erroParaOLog(erro) })
		}
	}

	/**
	 * O título da notificação a cada aparelho ativo do destinatário, um de cada vez no provedor. **Nunca
	 * lança**: push é efeito externo, e a falha de um aparelho não pára os outros nem o e-mail. Só o título
	 * e o caminho do Hub saem, como no e-mail; `TOKEN_MORTO` apaga o aparelho.
	 */
	private async enviarPush(linha: LinhaDoEmail): Promise<void> {
		if (!this.pushProvider) return
		const provedor = this.pushProvider
		try {
			const aparelhos = await db
				.select({ token: dispositivoDaEquipe.token })
				.from(dispositivoDaEquipe)
				.innerJoin(usuario, eq(usuario.id, dispositivoDaEquipe.usuarioId))
				.where(and(eq(dispositivoDaEquipe.usuarioId, linha.destinatarioId), eq(usuario.ativo, true)))

			const dados = {
				caminho: caminhoNoHub(linha, linha.papel as Papel),
				notificacaoId: linha.id,
			}
			await Promise.all(
				aparelhos.map(async ({ token }) => {
					try {
						const resultado = await comLimite(
							provedor.enviar({ token, titulo: linha.titulo, corpo: 'Toque para abrir no DW Hub', dados }),
							this.limiteDoEnvioMs,
						)
						if (resultado === 'TOKEN_MORTO') {
							await db.delete(dispositivoDaEquipe).where(eq(dispositivoDaEquipe.token, token))
						}
					} catch (erro) {
						// o id da notificação, e não o token (credencial de entrega) nem o e-mail
						console.error('notificacao: falha no push da equipe', {
							notificacaoId: linha.id,
							erro: erroParaOLog(erro),
						})
					}
				}),
			)
		} catch (erro) {
			console.error('notificacao: falha ao buscar os aparelhos da equipe', {
				notificacaoId: linha.id,
				erro: erroParaOLog(erro),
			})
		}
	}

	/**
	 * O resumo das 8 h: um e-mail por destinatário ativo com as notificações `AGUARDANDO_RESUMO`.
	 * Enviado, as linhas viram `ENVIADO`; falhou, continuam esperando e entram no resumo de amanhã.
	 * Rodar de novo não reenvia: a segunda rodada não acha nada. Devolve quantos receberam.
	 */
	async enviarResumoDiario(): Promise<number> {
		const linhas = await db
			.select({
				id: notificacao.id,
				titulo: notificacao.titulo,
				destinatarioId: notificacao.destinatarioId,
				para: usuario.email,
			})
			.from(notificacao)
			.innerJoin(usuario, eq(usuario.id, notificacao.destinatarioId))
			.where(and(eq(notificacao.email, 'AGUARDANDO_RESUMO'), eq(usuario.ativo, true)))
			.orderBy(asc(notificacao.criadaEm), asc(notificacao.id))

		const porDestinatario = new Map<string, { para: string; ids: string[]; titulos: string[] }>()
		for (const linha of linhas) {
			const grupo = porDestinatario.get(linha.destinatarioId) ?? { para: linha.para, ids: [], titulos: [] }
			grupo.ids.push(linha.id)
			grupo.titulos.push(linha.titulo)
			porDestinatario.set(linha.destinatarioId, grupo)
		}

		const enviados = await Promise.all(
			[...porDestinatario].map(async ([destinatarioId, grupo]) => {
				try {
					await comLimite(
						this.emailProvider.enviar(emailDoResumo(grupo.para, grupo.titulos)),
						this.limiteDoEnvioMs,
					)
				} catch (erro) {
					// o id, e não o e-mail de quem recebe (task 49)
					console.error('notificacao: falha no resumo diário', { destinatarioId, erro: erroParaOLog(erro) })
					return false
				}
				await db
					.update(notificacao)
					.set({
						email: 'ENVIADO',
						emailTentadoEm: new Date(),
						emailTentativas: sql`${notificacao.emailTentativas} + 1`,
					})
					.where(and(inArray(notificacao.id, grupo.ids), eq(notificacao.email, 'AGUARDANDO_RESUMO')))
				return true
			}),
		)
		return enviados.filter(Boolean).length
	}

	/**
	 * O que ficou para trás: `PENDENTE` com mais de 5 minutos (o despacho morreu no meio) e `FALHOU`
	 * com menos de 3 tentativas, a última há mais de 15 minutos. Só para destinatário ativo.
	 * Devolve quantos saíram.
	 */
	async reenviar(agora: Date): Promise<number> {
		const pendenteEsquecido = new Date(agora.getTime() - PENDENTE_ESQUECIDO_MS)
		const podeTentarDeNovo = new Date(agora.getTime() - INTERVALO_ENTRE_TENTATIVAS_MS)
		const linhas = await db
			.select({ ...LINHA_DO_EMAIL, email: notificacao.email })
			.from(notificacao)
			.innerJoin(usuario, eq(usuario.id, notificacao.destinatarioId))
			.where(
				and(
					eq(usuario.ativo, true),
					or(
						and(eq(notificacao.email, 'PENDENTE'), lt(notificacao.criadaEm, pendenteEsquecido)),
						and(
							eq(notificacao.email, 'FALHOU'),
							lt(notificacao.emailTentativas, MAXIMO_DE_TENTATIVAS),
							or(isNull(notificacao.emailTentadoEm), lt(notificacao.emailTentadoEm, podeTentarDeNovo)),
						),
					),
				),
			)

		const resultados = await Promise.all(
			linhas.map(linha => this.enviar(linha, linha.email as 'PENDENTE' | 'FALHOU')),
		)
		return resultados.filter(estado => estado === 'ENVIADO').length
	}

	/**
	 * Tenta um e-mail e grava o resultado, contando a tentativa. Só mexe na linha se ela ainda está no
	 * estado em que foi lida: outro despacho que chegou antes vence.
	 */
	private async enviar(
		linha: LinhaDoEmail,
		estadoLido: 'PENDENTE' | 'FALHOU',
	): Promise<'ENVIADO' | 'FALHOU'> {
		let estado: 'ENVIADO' | 'FALHOU' = 'ENVIADO'
		try {
			await comLimite(
				this.emailProvider.enviar(
					emailDaNotificacao(linha.para, linha.titulo, caminhoNoHub(linha, linha.papel as Papel)),
				),
				this.limiteDoEnvioMs,
			)
		} catch (erro) {
			estado = 'FALHOU'
			console.error('notificacao: falha no envio do e-mail', {
				notificacaoId: linha.id,
				erro: erroParaOLog(erro),
			})
		}
		await db
			.update(notificacao)
			.set({
				email: estado,
				emailTentadoEm: new Date(),
				emailTentativas: sql`${notificacao.emailTentativas} + 1`,
			})
			.where(and(eq(notificacao.id, linha.id), eq(notificacao.email, estadoLido)))
		return estado
	}
}

/**
 * Como obter o despacho em uso. O `Handler` não recebe dependência por construtor e não sabe de
 * qual container veio — em produção é o raiz (`src/index.ts`), no teste é o filho do `TestBed` —,
 * então quem monta o container define a fábrica. Estado de módulo, como `eventosEmMemoria`.
 *
 * Fábrica, e não instância, para o despacho nascer só no primeiro envio: o `ResendEmailProvider`
 * lança no construtor sem `RESEND_API_KEY`, e resolvê-lo na inicialização derrubaria a API inteira
 * por causa do e-mail.
 */
let fabricaDoDespacho: (() => DespachoDeNotificacoes) | null = null

export function definirDespacho(fabrica: (() => DespachoDeNotificacoes) | null): void {
	fabricaDoDespacho = fabrica
}

/**
 * O despacho em uso, criado agora pela fábrica. Sem fábrica, ou sem conseguir criar (Resend sem
 * chave), devolve `null` e as linhas ficam como estão — `PENDENTE` ou `AGUARDANDO_RESUMO` — para a
 * próxima rodada. Fábrica ausente fora dos testes é configuração errada e vai para o log; nos testes
 * é o normal de quem não monta o `SHARED_REGISTRY`, e o aviso só encheria a saída.
 */
function despachoDisponivel(motivo: string): DespachoDeNotificacoes | null {
	if (!fabricaDoDespacho) {
		if (process.env.NODE_ENV !== 'test') {
			console.warn(`notificacao: nenhum despacho definido (${motivo}); e-mails ficam para depois`)
		}
		return null
	}
	try {
		return fabricaDoDespacho()
	} catch (erro) {
		console.error(`notificacao: despacho indisponível (${motivo}); e-mails ficam para depois`, {
			erro: erroParaOLog(erro),
		})
		return null
	}
}

export async function despacharNotificacoes(ids: readonly string[]): Promise<void> {
	if (ids.length === 0) return
	await despachoDisponivel('despacho')?.despachar(ids)
}

/**
 * O resumo das 8 h pelo despacho em uso. As rotinas chamam por aqui, e não por injeção: sem e-mail
 * configurado a detecção ainda precisa rodar, e injetar o despacho faria a rotina inteira falhar ao
 * ser montada.
 */
export async function enviarResumoDiario(): Promise<number> {
	return (await despachoDisponivel('resumo diário')?.enviarResumoDiario()) ?? 0
}

export async function reenviarEmails(agora: Date): Promise<number> {
	return (await despachoDisponivel('reenvio')?.reenviar(agora)) ?? 0
}
