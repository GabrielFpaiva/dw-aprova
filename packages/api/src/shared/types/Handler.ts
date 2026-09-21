import type { AcaoAuditada, DadosDe } from '@shared/auditoria/acoes'
import { gravarEventos } from '@shared/auditoria/gravar'
import type { AuthErrors } from '@shared/auth/AuthErrors'
import type { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import type { infer as Infer, ZodType } from 'zod'
import { BaseError } from './BaseError'
import type { ExecutionContext } from './ExecutionContext'
import type { Transaction } from './UnitOfWork'

export abstract class Handler<TInput extends ZodType, TOutput extends ZodType> {
	abstract readonly name: string
	abstract readonly inputSchema: TInput
	abstract readonly outputSchema: TOutput

	/**
	 * Quem pode executar. `undefined` exige apenas estar autenticado.
	 *
	 * A permissão fica aqui, e não na rota, porque o usecase também é chamado por job e
	 * por outro usecase — nesses caminhos não existe requisição HTTP para checar nada.
	 */
	readonly papeis?: readonly Papel[]

	/** Marca o usecase que roda sem sessão, como o onboarding antes de existir conta. */
	readonly publico: boolean = false

	/**
	 * Se o usecase muda estado — e então tem de deixar `EventoAuditoria` — ou só lê.
	 *
	 * Abstrato de propósito: usecase novo não compila sem escolher. Com dezenas de usecases e as
	 * telas trazendo mais, esquecer a auditoria tem de ser erro, não descuido, porque evento não
	 * gravado não se recupera. Leitura que também deixa rastro (abrir documento) é `registra`.
	 */
	abstract readonly auditoria: 'registra' | 'somente-leitura'

	declare readonly input: Infer<TInput>
	declare readonly output: Infer<TOutput>

	async execute(input: unknown, ctx: ExecutionContext = {}): Promise<Infer<TOutput>> {
		this.autorizar(ctx)
		const parsed = this.inputSchema.parse(input) as Infer<TInput>
		if (this.auditoria === 'somente-leitura') {
			return this.outputSchema.parse(await this.handle(parsed, ctx)) as Infer<TOutput>
		}

		/**
		 * Um registro por execução, e nunca herdado: o `ctx` de um usecase aninhado ganha o
		 * próprio, senão um que esquecesse de auditar passaria escondido atrás dos eventos do de
		 * fora.
		 */
		const registro = { eventos: 0 }
		const result = await this.handle(parsed, { ...ctx, registroDeAuditoria: registro })

		/**
		 * Usecase que declara `registra` e não auditou é defeito de programação. Aqui a ação já
		 * está gravada — o evento entra na transação curta do próprio usecase, e não numa
		 * transação em volta do `handle` inteiro, para não prender conexão do Postgres durante
		 * chamada de rede (ver `BaixarDocumento`). Por isso a garantia de verdade é de compilação
		 * (`auditoria` é abstrato) e dos testes de cada usecase; este erro é o alarme.
		 */
		if (registro.eventos === 0) {
			throw new BaseError('AUDITORIA_NAO_REGISTRADA', { usecase: this.name })
		}
		return this.outputSchema.parse(result) as Infer<TOutput>
	}

	/**
	 * Grava o evento da ação **agora**, na transação em que a ação é escrita — é o que faz os
	 * dois caírem ou ficarem juntos. O autor não entra aqui: sai do `ctx`, nunca da entrada.
	 *
	 * O `this` tipado amarra `dados` ao formato da ação do próprio usecase, pelo `name` literal
	 * dele — o formato de cada ação está em `shared/auditoria/acoes.ts`.
	 *
	 * Chamado fora do `execute` (o `AvancarEtapa.peloFinanciamento`), grava do mesmo jeito e
	 * conta na execução de quem chamou, pelo `ctx` que ela repassou.
	 */
	protected async auditar<A extends AcaoAuditada>(
		this: { readonly name: A; readonly auditoria: 'registra' | 'somente-leitura'; readonly publico: boolean },
		tx: Transaction,
		ctx: ExecutionContext,
		evento: {
			entidade: string
			entidadeId: string
			clienteId: string | null
			dados: DadosDe<A>
			autorUsuarioId?: string
		},
	): Promise<void> {
		if (this.auditoria !== 'registra') {
			throw new BaseError('AUDITORIA_FORA_DE_ESCRITA', { usecase: this.name })
		}
		await gravarEventos(
			[{ acao: this.name, ...evento, dados: evento.dados as Record<string, unknown> }],
			ctx,
			this.publico,
			tx,
		)
		if (ctx.registroDeAuditoria) ctx.registroDeAuditoria.eventos += 1
	}

	protected autorizar(ctx: ExecutionContext): void {
		if (this.publico) return

		if (!ctx.usuario) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO')
		}

		if (this.papeis && !this.papeis.includes(ctx.usuario.papel)) {
			throw new BaseError<AuthErrors>('NAO_AUTORIZADO', { papel: ctx.usuario.papel, usecase: this.name })
		}
	}

	protected abstract handle(input: Infer<TInput>, ctx: ExecutionContext): Promise<Infer<TOutput>>

	protected async withTransaction<T>(ctx: ExecutionContext, fn: (tx: Transaction) => Promise<T>): Promise<T> {
		if (ctx.tx) return fn(ctx.tx)
		return db.transaction(fn)
	}
}
