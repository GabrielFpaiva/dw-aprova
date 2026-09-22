import { db } from '@shared/db/drizzle'
import { notificacao, usuario } from '@shared/db/drizzle/schema'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
import { and, eq, inArray } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { emailDaNotificacao } from './email'

/** A promessa, ou um erro se ela não terminar a tempo. */
function comLimite<T>(promessa: Promise<T>, ms: number): Promise<T> {
	let relogio: ReturnType<typeof setTimeout> | undefined
	const esgotou = new Promise<never>((_, rejeitar) => {
		relogio = setTimeout(() => rejeitar(new Error(`envio sem resposta em ${ms} ms`)), ms)
	})
	return Promise.race([promessa, esgotou]).finally(() => clearTimeout(relogio))
}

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

	constructor(private readonly emailProvider: EmailProvider) {}

	async despachar(ids: readonly string[]): Promise<void> {
		if (ids.length === 0) return
		try {
			const linhas = await db
				.select({ id: notificacao.id, titulo: notificacao.titulo, para: usuario.email })
				.from(notificacao)
				.innerJoin(usuario, eq(usuario.id, notificacao.destinatarioId))
				.where(and(inArray(notificacao.id, [...ids]), eq(notificacao.email, 'PENDENTE')))

			await Promise.all(linhas.map(linha => this.enviar(linha)))
		} catch (erro) {
			console.error('notificacao: falha no despacho', { ids, erro })
		}
	}

	private async enviar(linha: { id: string; titulo: string; para: string }): Promise<void> {
		let estado: 'ENVIADO' | 'FALHOU' = 'ENVIADO'
		try {
			await comLimite(
				this.emailProvider.enviar(emailDaNotificacao(linha.para, linha.titulo)),
				this.limiteDoEnvioMs,
			)
		} catch (erro) {
			estado = 'FALHOU'
			console.error('notificacao: falha no envio do e-mail', { notificacaoId: linha.id, erro })
		}
		await db
			.update(notificacao)
			.set({ email: estado, emailTentadoEm: new Date() })
			.where(and(eq(notificacao.id, linha.id), eq(notificacao.email, 'PENDENTE')))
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
 * Sem despacho definido, ou sem conseguir criá-lo, as linhas ficam `PENDENTE` para a parte 3.
 * Despacho ausente fora dos testes é configuração errada e vai para o log; nos testes é o normal
 * de quem não monta o `SHARED_REGISTRY`, e o aviso só encheria a saída.
 */
export async function despacharNotificacoes(ids: readonly string[]): Promise<void> {
	if (ids.length === 0) return
	if (!fabricaDoDespacho) {
		if (process.env.NODE_ENV !== 'test') {
			console.warn('notificacao: nenhum despacho definido; e-mails ficam PENDENTE', { ids })
		}
		return
	}
	let despacho: DespachoDeNotificacoes
	try {
		despacho = fabricaDoDespacho()
	} catch (erro) {
		console.error('notificacao: despacho indisponível; e-mails ficam PENDENTE', { ids, erro })
		return
	}
	await despacho.despachar(ids)
}
