import { db } from '@shared/db/drizzle'
import { notificacao, usuario } from '@shared/db/drizzle/schema'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
import { and, eq, inArray } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { emailDaNotificacao } from './email'

/**
 * Envia o e-mail das notificações `PENDENTE`, depois do commit da ação que as criou.
 *
 * Relê as linhas pelo id com `email = 'PENDENTE'`: id de transação desfeita não existe mais e é
 * ignorado sozinho. **Nunca lança** — e-mail é efeito externo, e a ação já está gravada; erro vira
 * `FALHOU`, e a linha fica para a rotina da parte 3 reenviar.
 */
@injectable()
export class DespachoDeNotificacoes {
	constructor(private readonly emailProvider: EmailProvider) {}

	async despachar(ids: readonly string[]): Promise<void> {
		if (ids.length === 0) return
		try {
			const linhas = await db
				.select({ id: notificacao.id, titulo: notificacao.titulo, para: usuario.email })
				.from(notificacao)
				.innerJoin(usuario, eq(usuario.id, notificacao.destinatarioId))
				.where(and(inArray(notificacao.id, [...ids]), eq(notificacao.email, 'PENDENTE')))

			for (const linha of linhas) {
				let estado: 'ENVIADO' | 'FALHOU' = 'ENVIADO'
				try {
					await this.emailProvider.enviar(emailDaNotificacao(linha.para, linha.titulo))
				} catch (erro) {
					estado = 'FALHOU'
					console.error('notificacao: falha no envio do e-mail', { notificacaoId: linha.id, erro })
				}
				await db
					.update(notificacao)
					.set({ email: estado, emailTentadoEm: new Date() })
					.where(and(eq(notificacao.id, linha.id), eq(notificacao.email, 'PENDENTE')))
			}
		} catch (erro) {
			console.error('notificacao: falha no despacho', { ids, erro })
		}
	}
}

/**
 * O despacho em uso. O `Handler` não recebe dependência por construtor e não sabe de qual
 * container veio — em produção é o raiz (`src/index.ts`), no teste é o filho do `TestBed` —,
 * então quem monta o container define o despacho. Estado de módulo, como `eventosEmMemoria`.
 */
let despachoAtual: DespachoDeNotificacoes | null = null

export function definirDespacho(despacho: DespachoDeNotificacoes | null): void {
	despachoAtual = despacho
}

/**
 * Sem despacho definido, as linhas ficam `PENDENTE` para a parte 3. Fora dos testes isso é
 * configuração errada e vai para o log; nos testes é o normal de quem não monta o
 * `SHARED_REGISTRY`, e o aviso só encheria a saída.
 */
export async function despacharNotificacoes(ids: readonly string[]): Promise<void> {
	if (ids.length === 0) return
	if (!despachoAtual) {
		if (process.env.NODE_ENV !== 'test') {
			console.warn('notificacao: nenhum despacho definido; e-mails ficam PENDENTE', { ids })
		}
		return
	}
	await despachoAtual.despachar(ids)
}
