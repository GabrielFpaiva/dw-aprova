import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	clienteDaUrl,
	destinoDaNovaNegociacao,
	ehCorridaPelaUnidade,
	empreendimentoPrimeiro,
	empreendimentoSaiuDaVenda,
	explicacaoDaCorrida,
	mensagemDaNovaNegociacao,
	preparoDaB10,
	unidadeMarcada,
} from './novaNegociacao'

describe('hub · B07 erro ao confirmar o bloqueio (anexo B, item 2)', () => {
	it('a corrida pela unidade vira a B12, não uma mensagem', () => {
		expect(ehCorridaPelaUnidade(new ErroDaApi(409, 'UNIDADE_INDISPONIVEL'))).toBe(true)
		expect(ehCorridaPelaUnidade(new ErroDaApi(409, 'UNIDADE_JA_EM_NEGOCIACAO'))).toBe(true)
		expect(ehCorridaPelaUnidade(new ErroDaApi(409, 'CLIENTE_JA_NEGOCIA'))).toBe(false)
		expect(ehCorridaPelaUnidade(new Error('rede'))).toBe(false)
	})

	it('cada recusa da API tem o seu texto, com o nome do cliente', () => {
		expect(mensagemDaNovaNegociacao(new ErroDaApi(409, 'INTERESSE_NAO_ESTA_PRONTO'), 'Thiago Souza')).toBe(
			'Thiago ainda não escolheu esse imóvel. Registre a escolha em Interesses antes de iniciar.',
		)
		expect(mensagemDaNovaNegociacao(new ErroDaApi(409, 'CLIENTE_JA_NEGOCIA'), 'Thiago Souza')).toBe(
			'Thiago já tem uma negociação aberta. Continue por ela, na página do cliente.',
		)
		expect(mensagemDaNovaNegociacao(new ErroDaApi(409, 'CREDITO_NAO_LIBERADO'), 'Thiago Souza')).toBe(
			'O lead de Thiago ainda não foi liberado. A negociação abre depois da liberação, em Meus leads.',
		)
		expect(mensagemDaNovaNegociacao(new ErroDaApi(404, 'INTERESSE_NAO_ENCONTRADO'), 'Thiago Souza')).toBe(
			'Esse interesse não está mais ativo. Atualize a página.',
		)
	})

	it('empreendimento fora da venda: "A lista foi atualizada." só com a releitura feita', () => {
		const falha = new ErroDaApi(409, 'EMPREENDIMENTO_INDISPONIVEL')
		expect(mensagemDaNovaNegociacao(falha, 'Thiago Souza', true)).toBe(
			'Esse empreendimento saiu da venda. A lista foi atualizada.',
		)
		expect(mensagemDaNovaNegociacao(falha, 'Thiago Souza', false)).toBe(
			'Esse empreendimento saiu da venda. Atualize a página para ver a situação de agora.',
		)
	})

	it('sessão expirada pede para entrar de novo', () => {
		expect(mensagemDaNovaNegociacao(new ErroDaApi(401, 'NAO_AUTENTICADO'), 'Thiago')).toBe(
			// o texto de toda ação (`textoGeralDaAcao`, task 48)
			'A sua sessão expirou. Entre de novo.',
		)
	})

	it('falha sem código conhecido, ou que não é da API, cai no genérico e não some calada', () => {
		expect(mensagemDaNovaNegociacao(new ErroDaApi(500, 'ERRO_INESPERADO'), 'Thiago')).toBe(
			'Não foi possível iniciar a negociação. Tente de novo.',
		)
		expect(mensagemDaNovaNegociacao(new Error('rede'), 'Thiago')).toBe(
			'Não foi possível iniciar a negociação. Tente de novo.',
		)
	})
})

describe('hub · B07 a trava da pré-aprovação do app (task 29, frente 4, P5)', () => {
	it('a pré-aprovação pendente tem frase própria, com o nome; o lead não liberado segue com a de antes', () => {
		const erro = new ErroDaApi(409, 'CREDITO_NAO_LIBERADO', { motivo: 'PRE_APROVACAO' })
		expect(mensagemDaNovaNegociacao(erro, 'Maria Souza')).toBe(
			'A pré-aprovação de Maria no app ainda não saiu. A negociação abre depois dela.',
		)
		expect(mensagemDaNovaNegociacao(new ErroDaApi(409, 'CREDITO_NAO_LIBERADO'), 'Maria Souza')).toContain(
			'Meus leads',
		)
	})
})

describe('hub · B07 qual unidade vem marcada (anexo B, item 3)', () => {
	const opcoes = [
		{ interesseId: 'a', disponivel: true },
		{ interesseId: 'b', disponivel: true },
		{ interesseId: 'c', disponivel: false },
	]

	it('a B05 leva o interesse clicado na URL', () => {
		expect(destinoDaNovaNegociacao('cli-1', 'b')).toBe('/dwhub/negociacoes/nova?cliente=cli-1&interesse=b')
		expect(destinoDaNovaNegociacao('cli-1')).toBe('/dwhub/negociacoes/nova?cliente=cli-1')
	})

	it('o interesse pedido vem marcado, e não a primeira disponível', () => {
		expect(unidadeMarcada(opcoes, null, 'b')).toBe('b')
	})

	it('a escolha do corretor na tela vale mais que o pedido', () => {
		expect(unidadeMarcada(opcoes, 'a', 'b')).toBe('a')
	})

	it('pedido indisponível ou que não está na lista cai na primeira disponível', () => {
		expect(unidadeMarcada(opcoes, null, 'c')).toBe('a')
		expect(unidadeMarcada(opcoes, null, 'sumiu')).toBe('a')
		expect(unidadeMarcada(opcoes, null, null)).toBe('a')
		expect(unidadeMarcada([{ interesseId: 'c', disponivel: false }], null, null)).toBeNull()
	})
})

describe('hub · B07 sem cliente válido na URL (item 10)', () => {
	it('sem valor, vazio ou fora do formato de UUID, não há cliente', () => {
		for (const valor of [undefined, null, '', 'abc']) expect(clienteDaUrl(valor)).toBeNull()
	})

	it('UUID v4 e v7 passam como vieram', () => {
		for (const v of ['0b8c2f4e-5d6a-4b7c-8e9f-0a1b2c3d4e5f', '01890a5d-ac96-774b-bcce-b302099a8057'])
			expect(clienteDaUrl(v)).toBe(v)
	})

	it('versão 0 e variante c não passam, como no z.uuid() da API', () => {
		expect(clienteDaUrl('0b8c2f4e-5d6a-0b7c-8e9f-0a1b2c3d4e5f')).toBeNull()
		expect(clienteDaUrl('0b8c2f4e-5d6a-4b7c-ce9f-0a1b2c3d4e5f')).toBeNull()
	})
})

describe('hub · B10 preparada pela URL (106.4, C-A12)', () => {
	const A = '0b8c2f4e-5d6a-4b7c-8e9f-0a1b2c3d4e5f'
	const B = '01890a5d-ac96-774b-bcce-b302099a8057'
	const lidos = [{ id: B }, { id: A }]

	/** A tabela da entrada: o `?empreendimento=` e o `&andar=` como a pessoa ou um link velho os deixam. */
	it('empreendimento da lista e andar válido: os dois valem', () => {
		for (const andar of ['TERREO', 'INTERMEDIARIO', 'ULTIMO'] as const)
			expect(preparoDaB10(A, andar, lidos)).toEqual({ empreendimentoId: A, preferencia: andar })
	})

	it('andar ausente, vazio, em minúscula, com espaço ou fora dos valores: só o empreendimento vale', () => {
		for (const andar of [null, undefined, '', 'terreo', ' ULTIMO', 'ULTIMO ', 'COBERTURA', 'null'])
			expect(preparoDaB10(A, andar, lidos)).toEqual({ empreendimentoId: A, preferencia: undefined })
	})

	it('empreendimento ausente, vazio, fora do formato de uuid ou fora da lista lida: nada vale, nem o andar', () => {
		const fora = '0b8c2f4e-5d6a-4b7c-8e9f-ffffffffffff'
		for (const valor of [null, undefined, '', 'abc', ` ${A}`, `${A} `, A.toUpperCase(), fora])
			expect(preparoDaB10(valor, 'ULTIMO', lidos)).toBeNull()
	})

	it('uuid de versão 0 ou variante c não passa, mesmo que esteja na lista (a régua da API)', () => {
		const v0 = '0b8c2f4e-5d6a-0b7c-8e9f-0a1b2c3d4e5f'
		expect(preparoDaB10(v0, 'ULTIMO', [{ id: v0 }])).toBeNull()
	})

	it('lista vazia: nada vale', () => {
		expect(preparoDaB10(A, 'ULTIMO', [])).toBeNull()
	})
})

describe('hub · B10, o cartão do empreendimento da URL vem primeiro (C-A12)', () => {
	const lista = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

	it('sobe o cartão e mantém a ordem dos outros', () => {
		expect(empreendimentoPrimeiro(lista, 'c').map(e => e.id)).toEqual(['c', 'a', 'b'])
		expect(empreendimentoPrimeiro(lista, 'a').map(e => e.id)).toEqual(['a', 'b', 'c'])
	})

	it('sem id, ou com id que não está na lista (a busca o tirou), a lista fica como veio', () => {
		expect(empreendimentoPrimeiro(lista, null).map(e => e.id)).toEqual(['a', 'b', 'c'])
		expect(empreendimentoPrimeiro(lista, 'z').map(e => e.id)).toEqual(['a', 'b', 'c'])
	})
})

describe('hub · B07 A4 e A5 (101-A)', () => {
	const GENERICA = 'Não foi possível iniciar a negociação. Tente de novo.'

	it('A4: o empreendimento que saiu da venda tem o seu texto, e a tela relê nele', () => {
		const erro = new ErroDaApi(409, 'EMPREENDIMENTO_INDISPONIVEL')
		const texto = mensagemDaNovaNegociacao(erro, 'Thiago Souza')
		expect(texto).toBe('Esse empreendimento saiu da venda. A lista foi atualizada.')
		expect(texto).not.toBe(GENERICA)
		expect(empreendimentoSaiuDaVenda(erro)).toBe(true)
		expect(empreendimentoSaiuDaVenda(new ErroDaApi(409, 'UNIDADE_INDISPONIVEL'))).toBe(false)
		expect(empreendimentoSaiuDaVenda(new Error('rede'))).toBe(false)
	})

	it('A5: UNIDADE_INDISPONIVEL tem o texto próprio, com o primeiro nome do cliente', () => {
		const texto = explicacaoDaCorrida(new ErroDaApi(409, 'UNIDADE_INDISPONIVEL'), 'Thiago Souza')
		expect(texto).toBe(
			'Essa unidade saiu do estoque antes de você confirmar. Nada foi registrado para o Thiago.',
		)
	})

	it('A5: o texto da corrida fica só para UNIDADE_JA_EM_NEGOCIACAO', () => {
		const texto = explicacaoDaCorrida(new ErroDaApi(409, 'UNIDADE_JA_EM_NEGOCIACAO'), 'Thiago Souza')
		expect(texto).toBe(
			'Outra negociação foi iniciada nessa unidade antes de você confirmar. A unidade saiu do estoque e nada foi registrado para o Thiago.',
		)
	})
})
