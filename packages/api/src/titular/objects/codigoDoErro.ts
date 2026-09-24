/**
 * O que um erro do envio pode ir para o log: o código, e nada da mensagem. A mensagem do provedor
 * de e-mail e o objeto de erro carregam o endereço do titular, e log não é lugar de dado pessoal.
 */
export function codigoDoErro(erro: unknown): string {
	if (typeof erro === 'object' && erro !== null) {
		const { code, name } = erro as { code?: unknown; name?: unknown }
		if (typeof code === 'string') return code
		if (typeof name === 'string') return name
	}
	return 'desconhecido'
}
