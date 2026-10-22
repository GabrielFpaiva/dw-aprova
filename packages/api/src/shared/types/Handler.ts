import type { AcaoAuditada, DadosDe } from '@shared/auditoria/acoes'
import { gravarEventos } from '@shared/auditoria/gravar'
import type { AuthErrors } from '@shared/auth/AuthErrors'
import type { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { despacharNotificacoes } from '@shared/notificacao/despacho'
import { type infer as Infer, ZodError, type ZodType } from 'zod'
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
	 * Marca o usecase que só o agendador executa (as rotinas periódicas). Ele exige `ctx.sistema` e
	 * não aceita sessão no lugar — rotina não é botão, nem para o administrador geral. E o contexto
	 * de sistema não abre usecase que não declara isto: não é passe livre.
	 */
	readonly sistema: boolean = false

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

		/**
		 * A fila de notificações a despachar é **herdada** por usecase aninhado — o contrário do
		 * registro de auditoria. Quem a abre é o primeiro `execute` da cadeia que não recebeu
		 * transação de fora: só ele sabe que as transações da ação já foram confirmadas quando o
		 * `handle` termina. Chamado com `ctx.tx` e sem fila, não despacha; as linhas ficam
		 * `PENDENTE` para a rotina da parte 3.
		 *
		 * O despacho roda no `finally`: uma transação curta já confirmada avisa mesmo se o `handle`
		 * lançar depois dela, e o que foi desfeito não está mais no banco para ser enviado.
		 */
		if (ctx.tx || ctx.notificacoesPendentes) return this.executarComAuditoria(parsed, ctx)
		const fila: string[] = []
		try {
			return await this.executarComAuditoria(parsed, { ...ctx, notificacoesPendentes: fila })
		} finally {
			await despacharNotificacoes(fila)
		}
	}

	private async executarComAuditoria(parsed: Infer<TInput>, ctx: ExecutionContext): Promise<Infer<TOutput>> {
		if (this.auditoria === 'somente-leitura') {
			return this.validarSaida(await this.handle(parsed, ctx))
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
		return this.validarSaida(result)
	}

	/**
	 * Saída que não bate com o próprio schema é bug do servidor, e não entrada ruim de quem chamou.
	 *
	 * Deixar o `ZodError` subir fazia a rota responder 400 ENTRADA_INVALIDA — e, num usecase de
	 * escrita, isso acontece **depois** do commit: a pessoa lê "confira os dados", repete e duplica
	 * a ação. Como `SAIDA_INVALIDA`, código que nenhuma rota mapeia, vira 500 e entra no log do
	 * `Router`, com o ZodError na `cause` dizendo qual campo saiu errado.
	 */
	private validarSaida(saida: unknown): Infer<TOutput> {
		try {
			return this.outputSchema.parse(saida) as Infer<TOutput>
		} catch (error) {
			if (!(error instanceof ZodError)) throw error
			const erro = new BaseError('SAIDA_INVALIDA', { usecase: this.name })
			erro.cause = error
			throw erro
		}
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
	 *
	 * As notificações que o evento gerar entram na fila do `ctx`, e o `execute` que a abriu manda
	 * os e-mails depois do commit.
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
			semPosse?: true
		},
	): Promise<void> {
		if (this.auditoria !== 'registra') {
			throw new BaseError('AUDITORIA_FORA_DE_ESCRITA', { usecase: this.name })
		}
		const notificacoes = await gravarEventos(
			[{ acao: this.name, ...evento, dados: evento.dados as Record<string, unknown> }],
			ctx,
			this.publico,
			tx,
		)
		ctx.notificacoesPendentes?.push(...notificacoes)
		if (ctx.registroDeAuditoria) ctx.registroDeAuditoria.eventos += 1
	}

	protected autorizar(ctx: ExecutionContext): void {
		if (this.sistema) {
			if (!ctx.sistema) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'rotina do agendador' })
			return
		}

		if (this.publico) return

		if (!ctx.usuario) {
			// A conta existe e foi desativada (task 106.9): 403, que leva ao aviso, e não 401, que leva ao login.
			if (ctx.contaDesativada) throw new BaseError<AuthErrors>('CONTA_DESATIVADA')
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
