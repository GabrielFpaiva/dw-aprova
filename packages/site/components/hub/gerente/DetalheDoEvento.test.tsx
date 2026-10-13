import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DetalheDoEvento } from './DetalheDoEvento'

const base = {
	tipo: 'TROCA_APROVADA' as const,
	titulo: 'Troca de unidade aprovada',
	quando: '20/08/2026 · 08:20',
	autor: { nome: 'Gabriel Ferreira', perfil: 'Gerente' },
	cliente: 'Carlos Henrique Lima',
	alvo: 'Carlos Henrique Lima · 302 → 610',
	destino: { rotulo: 'Abrir a negociação', href: '/dwhub/negociacoes/n1' },
	pares: [
		{ rotulo: 'Motivo', valor: 'o cliente pediu um andar mais alto' },
		{ rotulo: 'Solicitação (id)', valor: '8f80bb97…', inteiro: '8f80bb97-0c4d-4e05-9783-e7a8d9fc4bdd' },
	],
}

describe('hub · A12.1 detalhe do evento', () => {
	it('mostra quem, cliente, sobre o quê, o link do registro e os dados gravados', () => {
		const html = renderToStaticMarkup(<DetalheDoEvento {...base} />)

		expect(html).toContain('role="dialog"')
		expect(html).toContain('Troca de unidade aprovada')
		expect(html).toContain('20/08/2026 · 08:20')
		expect(html).toContain('<dd>Gabriel Ferreira · Gerente</dd>')
		expect(html).toContain('<dd>Carlos Henrique Lima</dd>')
		expect(html).toContain('href="/dwhub/negociacoes/n1"')
		expect(html).toContain('Dados registrados')
		expect(html).toContain('<dd>o cliente pediu um andar mais alto</dd>')
		expect(html).toContain('title="8f80bb97-0c4d-4e05-9783-e7a8d9fc4bdd"')
		expect(html).toContain('aria-label="Fechar"')
	})

	it('sem cliente, destino nem dados, as linhas e a seção somem; o sistema sai sem perfil', () => {
		const html = renderToStaticMarkup(
			<DetalheDoEvento
				{...base}
				autor={{ nome: 'Sistema', perfil: null }}
				cliente={null}
				destino={null}
				pares={[]}
			/>,
		)

		expect(html).toContain('<dd>Sistema</dd>')
		expect(html).not.toContain('>Cliente<')
		expect(html).not.toContain('>Registro<')
		expect(html).not.toContain('Dados registrados')
	})
})
