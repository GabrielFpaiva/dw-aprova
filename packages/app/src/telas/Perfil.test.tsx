import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MeusDados } from '../api/tipos'
import { Perfil } from './Perfil'

const nada = () => {}
const dados: MeusDados = {
	nome: 'Maria de Souza Lima',
	cpfMascarado: '***.456.789-**',
	email: 'maria@email.com',
	telefone: '(83) 9 9999-0000',
	renda: { tipo: 'INFORMAL', valorMensalCentavos: null },
}
const html = (d: MeusDados | undefined) =>
	renderToStaticMarkup(<Perfil dados={d} aoIr={nada} aoAbrirDocumentos={nada} aoSair={nada} saindo={false} />)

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

	it('campo nulo some e, sem nenhum dado, o cartão "Seus dados" some junto', () => {
		const h = html({ nome: null, cpfMascarado: '', email: null, telefone: null, renda: null })
		expect(h).not.toContain('Seus dados')
		expect(h).not.toContain('<dt')
		expect(h).toContain('Atalhos')
	})
})
