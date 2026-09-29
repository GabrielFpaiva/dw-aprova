import { RegistroDeAcessoNegado } from '@shared/auth/RegistroDeAcessoNegado'
import { BaseError } from '@shared/types/BaseError'
import type { Handler } from '@shared/types/Handler'
import { toHttpResponse } from '@shared/utils/HttpError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import type { Context, Hono, MiddlewareHandler } from 'hono'
import { container } from 'tsyringe-neo'
import { ZodError, type ZodType } from 'zod'
import type { HonoEnv } from './HonoEnv'

type HandlerClass = new (
	// biome-ignore lint/suspicious/noExplicitAny: o container resolve as dependências do construtor
	...args: any[]
) => Handler<ZodType, ZodType>

export interface RouteOptions {
	/**
	 * Código de domínio para status HTTP. O que não estiver aqui vira 500, de propósito:
	 * ver a nota em `toHttpResponse`.
	 */
	erros?: Record<string, number>
	/** Sucesso quando o padrão 200 não serve — criação devolve 201. */
	status?: number
	/**
	 * Middlewares que rodam só nesta rota, antes do usecase.
	 *
	 * Fica aqui, e não no `createApp`, porque o que é específico de uma rota tem que estar
	 * declarado ao lado dela: o rate limit da identificação não pode virar comportamento
	 * global sem alguém decidir isso de propósito.
	 */
	middlewares?: MiddlewareHandler<HonoEnv>[]
	/**
	 * A saída do usecase é `ArquivoDeSaida`, e a resposta é o binário, não JSON.
	 *
	 * O usecase continua puro e validado por Zod — só o `Router` decide, aqui, que aquele
	 * `Uint8Array` vira corpo da resposta em vez de um campo dentro de um objeto JSON. O
	 * caminho de erro não muda: erro de domínio nesta rota responde JSON do mesmo jeito.
	 */
	resposta?: 'arquivo'
}

/** A saída de um usecase montado numa rota de arquivo. Ver `RouteOptions.resposta`. */
export interface ArquivoDeSaida {
	readonly bytes: Uint8Array
	readonly nomeArquivo: string
	readonly contentType: string
}

export interface Router {
	get(caminho: string, handler: HandlerClass, opcoes?: RouteOptions): Router
	post(caminho: string, handler: HandlerClass, opcoes?: RouteOptions): Router
	put(caminho: string, handler: HandlerClass, opcoes?: RouteOptions): Router
	patch(caminho: string, handler: HandlerClass, opcoes?: RouteOptions): Router
	delete(caminho: string, handler: HandlerClass, opcoes?: RouteOptions): Router
}

type Metodo = keyof Router

const ERROS_DE_ACESSO: Record<string, number> = {
	NAO_AUTENTICADO: 401,
	NAO_AUTORIZADO: 403,
}

/**
 * Os erros que o `Handler` só descobre depois de o `handle` terminar — numa escrita, depois do
 * commit. Continuam 500 (e entram no log), mas com o próprio código na resposta: o 500 genérico
 * fazia a tela dizer "Tente de novo", e a pessoa repetia uma ação que já estava gravada.
 */
const ERROS_DEPOIS_DA_ACAO: Record<string, number> = {
	SAIDA_INVALIDA: 500,
	AUDITORIA_NAO_REGISTRADA: 500,
}

/**
 * Junta os pedaços de onde a entrada pode vir numa única entrada para o usecase.
 *
 * A precedência é body, depois query, depois parâmetro de rota: o `:id` da URL é a
 * identidade do recurso e não pode ser sobrescrito pelo que o cliente mandou no corpo.
 */
async function montarEntrada(c: Context): Promise<Record<string, unknown>> {
	const query = c.req.query()
	const params = c.req.param()

	let body: Record<string, unknown> = {}
	if (c.req.method !== 'GET' && c.req.method !== 'DELETE') {
		try {
			const lido = await c.req.json()
			if (lido && typeof lido === 'object') body = lido as Record<string, unknown>
		} catch {
			body = {}
		}
	}

	return { ...body, ...query, ...params }
}

/**
 * Grava a tentativa barrada, para o aviso da tela 05 ("Sem permissão") de que ela fica
 * registrada em auditoria.
 *
 * Melhor esforço, de propósito: se `RegistroDeAcessoNegado` não estiver registrado no
 * container raiz — como em suites que testam o Router isolado e não montam o
 * `SHARED_REGISTRY` — ou se a escrita falhar, a resposta 403 segue normalmente. Auditoria
 * indisponível não pode virar 500 numa recusa que já era esperada.
 */
async function registrarAcessoNegado(usecase: string, usuario: { id: string; papel: string } | undefined) {
	if (!usuario) return

	await tryCatchAsync(() =>
		// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
		(container.resolve(RegistroDeAcessoNegado as any) as RegistroDeAcessoNegado).registrar({
			usuarioId: usuario.id,
			papel: usuario.papel,
			usecase,
		}),
	)
}

/** E-mail e CPF/CNPJ (com ou sem pontuação) que aparecerem no texto do log. */
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g
const DOCUMENTO = /\b(\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})\b/g

/** A rede de segurança do log: o que escapou da descrição de cada erro não sai com CPF nem e-mail. */
export function semDadoPessoal(texto: string): string {
	return texto.replace(EMAIL, '[e-mail]').replace(DOCUMENTO, '[documento]')
}

function propriedade(erro: Error, nome: string): unknown {
	return (erro as unknown as Record<string, unknown>)[nome]
}

/**
 * A mensagem de um erro, sem o que a biblioteca copia da entrada para dentro dela:
 *
 * - `DrizzleQueryError` traz `params: ...`, os valores da query (CPF, nome, e-mail de quem se
 *   grava). Fica a query, que tem só os `$1`.
 * - O erro do `pg` ecoa o valor recusado entre aspas (`invalid input syntax for type uuid: "..."`).
 *   Fica o código SQLSTATE e a mensagem sem o valor.
 * - O `stack` do `ZodError` do Zod 4 é só "ZodError": o que saiu errado vai como caminho e código
 *   de cada problema, sem a mensagem, que pode ser montada com o valor.
 */
function mensagemSegura(erro: Error): string {
	if (erro instanceof ZodError) {
		return erro.issues.map(i => `${i.path.map(String).join('.') || '(raiz)'}: ${i.code}`).join('; ')
	}
	const query = propriedade(erro, 'query')
	if (typeof query === 'string' && 'params' in erro) return `Failed query: ${query}`
	const sqlstate = propriedade(erro, 'code')
	if (typeof sqlstate === 'string' && 'severity' in erro) {
		return `${sqlstate} ${erro.message.replace(/"[^"]*"/g, '"…"')}`
	}
	return erro.message
}

/** Nome, mensagem segura e as linhas `at` da stack — sem a primeira, que repete a mensagem crua. */
function descreverErro(erro: unknown): string {
	if (!(erro instanceof Error)) return String(erro)
	const nome = erro.name === 'Error' ? erro.constructor.name : erro.name
	const linhas = (erro.stack ?? '').split('\n').filter(linha => /^\s+at /.test(linha))
	return [`${nome}: ${mensagemSegura(erro)}`, ...linhas].join('\n')
}

/**
 * O erro e a cadeia de `cause` dele, prontos para o log. Exportado para o `onError` do App usar o
 * mesmo filtro.
 */
export function erroParaOLog(erro: unknown): string {
	const partes = [descreverErro(erro)]
	let causa = erro instanceof Error ? erro.cause : undefined
	for (let nivel = 0; causa !== undefined && nivel < 4; nivel++) {
		partes.push(`causa: ${descreverErro(causa)}`)
		causa = causa instanceof Error ? causa.cause : undefined
	}
	return semDadoPessoal(partes.join('\n'))
}

/**
 * Registra no log do servidor (o do Render) o erro que virou 5xx.
 *
 * O `Router` devolve a resposta de erro por conta própria, então o `onError` do App nunca vê o
 * que passa por aqui: sem este log, um 500 em produção não deixa rastro. 4xx não entra — é
 * recusa esperada, não incidente.
 *
 * Leva o método, a rota **declarada** (`/negociacoes/:id`, não o id de verdade), o usecase, o
 * código e a stack. Nunca o corpo nem a query, que carregam CPF, nome e renda; nem o `details`
 * do `BaseError`, que é contexto interno sem garantia de não ter dado pessoal. A causa entra
 * pela stack dela, filtrada por `erroParaOLog` (a falha de banco traz os parâmetros da query).
 */
function logarErroDoServidor(c: Context<HonoEnv>, usecase: string, status: number, error: unknown): void {
	const codigo = error instanceof BaseError ? error.code : 'ERRO_INESPERADO'
	console.error(
		`[api] ${status} ${c.req.method} ${c.req.routePath} (${usecase}) ${codigo}\n${erroParaOLog(error)}`,
	)
}

/**
 * Expõe usecases como endpoints.
 *
 * Quem pode chamar está declarado no próprio Handler (`papeis` / `publico`), então o router
 * não decide permissão — ele entrega o usuário do contexto e traduz o erro em status.
 */
export function createRouter(app: Hono<HonoEnv>): Router {
	function registrar(
		metodo: Metodo,
		caminho: string,
		handler: HandlerClass,
		opcoes: RouteOptions = {},
	): Router {
		const executar = async (c: Context<HonoEnv>) => {
			const usecase = container.resolve(handler)
			const entrada = await montarEntrada(c)

			try {
				const saida = await usecase.execute(entrada, {
					usuario: c.get('usuario'),
					clienteId: c.get('clienteId'),
					sistema: c.get('sistema'),
				})

				if (opcoes.resposta === 'arquivo') {
					const { bytes, nomeArquivo, contentType } = saida as ArquivoDeSaida
					c.header('content-type', contentType)
					// `filename*=UTF-8''...`, e não `filename="..."` cru: o nome guarda o acento do
					// arquivo do usuário, e um byte fora do ASCII cru tornaria o header inválido.
					c.header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(nomeArquivo)}`)
					// Documento de cliente: nem o navegador nem um proxy no caminho guardam cópia.
					c.header('cache-control', 'private, no-store')
					// Hono tipa `body` para não aceitar `Uint8Array` direto nesta sobrecarga, mas
					// aceita em runtime — é o corpo binário de verdade que ele espera escrever.
					return c.body(bytes as unknown as ArrayBuffer, (opcoes.status ?? 200) as 200)
				}

				return c.json(saida, (opcoes.status ?? 200) as 200)
			} catch (error) {
				if (error instanceof BaseError && error.code === 'NAO_AUTORIZADO') {
					await registrarAcessoNegado(usecase.name, c.get('usuario'))
				}

				const { body, status } = toHttpResponse(error, {
					...ERROS_DE_ACESSO,
					...ERROS_DEPOIS_DA_ACAO,
					...opcoes.erros,
				})
				if (status >= 500) logarErroDoServidor(c, usecase.name, status, error)
				return c.json(body, status as 400)
			}
		}

		// Um `app.on` por middleware, e não um spread no `app[metodo]`, porque a sobrecarga
		// variádica do Hono lê o primeiro argumento espalhado como handler e perde o caminho.
		for (const middleware of opcoes.middlewares ?? []) {
			app.on(metodo.toUpperCase(), caminho, middleware)
		}
		app[metodo](caminho, executar)

		return router
	}

	const router: Router = {
		get: (caminho, handler, opcoes) => registrar('get', caminho, handler, opcoes),
		post: (caminho, handler, opcoes) => registrar('post', caminho, handler, opcoes),
		put: (caminho, handler, opcoes) => registrar('put', caminho, handler, opcoes),
		patch: (caminho, handler, opcoes) => registrar('patch', caminho, handler, opcoes),
		delete: (caminho, handler, opcoes) => registrar('delete', caminho, handler, opcoes),
	}

	return router
}
