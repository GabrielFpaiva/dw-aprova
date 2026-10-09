import { ZodError } from 'zod'

/**
 * O erro pronto para o log do servidor (o do Render), sem dado pessoal. Nasceu no `Router` (#137) e
 * mora aqui desde a task 49, para o `onError` do App, o despacho das notificações e as rotinas usarem
 * o mesmo filtro: todo `console.error` com um erro passa por `erroParaOLog`, nunca o erro cru.
 */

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
 * O erro e a cadeia de `cause` dele, prontos para o log. Nunca o `details` do `BaseError`, que é
 * contexto interno sem garantia de não ter dado pessoal (o do e-mail traz a mensagem do Resend, que
 * pode citar o destinatário).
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
