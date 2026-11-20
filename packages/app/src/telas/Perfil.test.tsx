import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MeusDados } from '../api/tipos'
import { type ExclusaoDaConta, Perfil } from './Perfil'

const nada = () => {}
const dados: MeusDados = {
	nome: 'Maria de Souza Lima',
	cpfMascarado: '***.456.789-**',
	email: 'maria@email.com',
	telefone: '(83) 9 9999-0000',
	renda: { tipo: 'INFORMAL', valorMensalCentavos: null },
}
const SEM_PEDIDO: ExclusaoDaConta = {
	pedido: null,
	confirmando: false,
	excluindo: false,
	erro: null,
	aoPedir: nada,
	aoCancelar: nada,
	aoConfirmar: nada,
}
const html = (d: MeusDados | undefined, exclusao: Partial<ExclusaoDaConta> = {}) =>
	renderToStaticMarkup(
		<Perfil
			dados={d}
			aoIr={nada}
			aoAbrirDocumentos={nada}
			aoSair={nada}
			saindo={false}
			exclusao={{ ...SEM_PEDIDO, ...exclusao }}
		/>,
	)

/** Task 116: topo com o nome, cartão "Seus dados" com ícone por linha, atalhos e "Sair". */
describe('22 · Perfil', () => {
	it('mostra o nome, os quatro dados e os dois atalhos', () => {
		const h = html(dados)
		expect(h).toContain('>Maria de Souza Lima<')
		for (const t of [
			'CPF',
			'Telefone',
			'E-mail',
			'Renda informada',
			'Meus documentos',
			'Minha compra',
			'Sair',
		])
			expect(h).toContain(`>${t}<`)
		expect(h).toContain('Sem carteira assinada')
	})

	/** O e2e do desktop e o leitor de tela acham a tela pelo título, que o novo topo não desenha. */
	it('o título "Perfil" segue como h1, só para o leitor de tela', () => {
		expect(html(dados)).toContain('<h1 class="sr-only">Perfil</h1>')
	})

	it('campo nulo some e, sem nenhum dado, o cartão "Seus dados" some junto', () => {
		const h = html({ nome: null, cpfMascarado: '', email: null, telefone: null, renda: null })
		expect(h).not.toContain('Seus dados')
		expect(h).not.toContain('<dt')
		expect(h).toContain('Atalhos')
	})

	/** Apple 5.1.1(v): o cliente inicia a exclusão da conta dentro do app, em duas etapas. */
	describe('exclusão da conta', () => {
		it('sem pedido, mostra o botão e nenhuma confirmação', () => {
			const h = html(dados)
			expect(h).toContain('>Excluir minha conta e dados<')
			expect(h).not.toContain('>Confirmar pedido de exclusão<')
		})

		it('na segunda etapa, explica o que acontece e pede a confirmação', () => {
			const h = html(dados, { confirmando: true })
			expect(h).toContain('A equipe da DW vai analisar o seu pedido')
			expect(h).toContain('obrigação legal')
			expect(h).toContain('>Confirmar pedido de exclusão<')
			expect(h).toContain('>Voltar<')
		})

		it('mostra o erro do pedido e não some com a confirmação', () => {
			const h = html(dados, { confirmando: true, erro: 'Não deu certo.' })
			expect(h).toContain('Não deu certo.')
		})

		it.each([
			['RECEBIDO', 'Pedido recebido'],
			['EM_ANALISE', 'Em análise'],
			['CONCLUIDO', 'Concluído'],
			['MANTIDO_POR_OBRIGACAO_LEGAL', 'obrigação legal'],
		] as const)('com pedido %s, mostra o estado em vez do botão', (situacao, texto) => {
			const h = html(dados, { pedido: { situacao } })
			expect(h).toContain(texto)
			expect(h).not.toContain('>Excluir minha conta e dados<')
		})

		it('pedido encerrado sem confirmar a identidade deixa pedir de novo', () => {
			expect(html(dados, { pedido: { situacao: 'ENCERRADO' } })).toContain('>Excluir minha conta e dados<')
		})
	})
})
