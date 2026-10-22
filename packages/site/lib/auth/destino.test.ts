import { describe, expect, it } from 'bun:test'
import { comDestino, destinoDaBusca, destinoDepoisDoLogin } from './destino'

/**
 * Task 43: quem abre o link do e-mail sem sessão volta, depois de entrar, à tela que tentou abrir. O
 * destino vem da URL, então é entrada de qualquer um: um link de phishing com `?destino=//outro.site`
 * não pode sair do domínio depois do login (redirecionamento aberto).
 */
describe('destinoDepoisDoLogin', () => {
	it('uma tela do Hub passa, com a query', () => {
		expect(destinoDepoisDoLogin('/dwhub/negociacoes/abc')).toBe('/dwhub/negociacoes/abc')
		expect(destinoDepoisDoLogin('/dwhub/clientes/1/documentos?aba=x')).toBe(
			'/dwhub/clientes/1/documentos?aba=x',
		)
		expect(destinoDepoisDoLogin('/dwhub')).toBe('/dwhub')
	})

	for (const bruto of [
		null,
		'',
		'//evil.com',
		// caminho do Hub com host de fora: o parser leria `/dwhub/...`, mas o host não é o nosso
		'//evil.com/dwhub/negociacoes/abc',
		'/\\evil.com',
		'https://evil.com',
		'https://evil.com/dwhub/negociacoes/abc',
		'javascript:alert(1)',
		'/%2F%2Fevil.com',
		'/outra',
		'/dwhubx',
		'/dwhub/../outra',
		'dwhub/negociacoes/abc',
		'/dwhub/login',
		'/dwhub/login?destino=/dwhub/leads',
		'/dwhub/duas-etapas',
		'/dwhub/convite/tok',
		'/dwhub/recuperar-senha',
		// task 101-F: a ativação do 2FA também é entrada; como destino, mandaria a pessoa a ela mesma
		'/dwhub/ativar-duas-etapas',
		'/dwhub/ativar-duas-etapas?destino=/dwhub/leads',
		// task 106.9: o aviso da conta desativada leva o destino; como destino, mandaria a reativada a ele mesmo
		'/dwhub/conta-desativada',
		'/dwhub/conta-desativada?destino=/dwhub/leads',
		// e a tela de recusa: a conta reativada que saiu dela não volta a uma recusa
		'/dwhub/sem-permissao',
		'/dwhub/sem-permissao?pagina=Clientes&exigido=GERENTE',
	])
		it(`${JSON.stringify(bruto)} vira o início do Hub`, () => {
			expect(destinoDepoisDoLogin(bruto)).toBe('/dwhub')
		})
})

describe('comDestino', () => {
	it('acrescenta o destino à rota de entrada, codificado', () => {
		expect(comDestino('/dwhub/login', '/dwhub/negociacoes/abc')).toBe(
			'/dwhub/login?destino=%2Fdwhub%2Fnegociacoes%2Fabc',
		)
	})

	it('junta com a query que a rota já tem', () => {
		expect(comDestino('/dwhub/login?sessao=encerrada', '/dwhub/leads?aba=NOVO')).toBe(
			'/dwhub/login?sessao=encerrada&destino=%2Fdwhub%2Fleads%3Faba%3DNOVO',
		)
	})

	it('o início do Hub, ou um destino recusado, não vira parâmetro: o login já leva para lá', () => {
		expect(comDestino('/dwhub/login', '/dwhub')).toBe('/dwhub/login')
		expect(comDestino('/dwhub/login', '//evil.com')).toBe('/dwhub/login')
		expect(comDestino('/dwhub/login?sessao=encerrada', '/dwhub/login')).toBe('/dwhub/login?sessao=encerrada')
	})
})

describe('destinoDaBusca', () => {
	it('lê o destino da query, já validado', () => {
		expect(destinoDaBusca('?destino=%2Fdwhub%2Fnegociacoes%2Fabc')).toBe('/dwhub/negociacoes/abc')
		expect(destinoDaBusca('?sessao=encerrada&destino=%2F%2Fevil.com')).toBe('/dwhub')
		expect(destinoDaBusca('')).toBe('/dwhub')
	})
})
