import { describe, expect, it, mock } from 'bun:test'
import { Paperclip } from 'lucide-react'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes/c1', useRouter: () => ({}) }))
const { Padrao } = await import('./Cliente.stories')
const { Cliente } = await import('./Cliente')

const vezes = (html: string, texto: string) => html.split(texto).length - 1

describe('hub · B16 cliente do corretor', () => {
	/** Teste de 28/09: navbar, cabeçalho e card mostravam o mesmo "Anexar documentos". */
	it('a ação do próximo passo aparece uma vez só, no card', () => {
		const props = {
			...(Padrao.args as ComponentProps<typeof Cliente>),
			doCorretor: true,
			proximoPasso: {
				titulo: 'Anexar documentos',
				detalhe: 'Faltam: RG e CPF.',
				botao: { rotulo: 'Anexar documentos', icone: Paperclip, aoClicar: () => {} },
			},
		}
		const html = renderToStaticMarkup(<Cliente {...props} />)
		// uma no subtítulo do card, uma no botão dele
		expect(vezes(html, 'Anexar documentos')).toBe(2)
		expect(html).not.toContain('Iniciar negociação')
	})

	/** Task 17 (B14): a entrada fixa para registrar interesse fica no painel da unidade, no Resumo. */
	describe('registrar interesse', () => {
		const base = {
			...(Padrao.args as ComponentProps<typeof Cliente>),
			doCorretor: true,
			proximoPasso: { titulo: 'Iniciar a negociação', detalhe: 'Escolha a unidade.' },
		}

		it('sem unidade em vista, o painel da unidade aparece só com o botão', () => {
			const html = renderToStaticMarkup(<Cliente {...base} unidade={null} aoRegistrarInteresse={() => {}} />)
			expect(html).toContain('Unidade de interesse')
			expect(vezes(html, 'Registrar interesse')).toBe(1)
			expect(html).not.toContain('Unidade em negociação')
		})

		it('com a unidade do interesse, o botão vem abaixo dos dados, sob o título que o painel recebe', () => {
			const html = renderToStaticMarkup(
				<Cliente
					{...base}
					unidade={{ ...(base.unidade as NonNullable<typeof base.unidade>), titulo: 'Unidade de interesse' }}
					aoRegistrarInteresse={() => {}}
				/>,
			)
			expect(html).toContain('Unidade de interesse')
			expect(html).toContain('Reserva do Vale')
			expect(vezes(html, 'Registrar interesse')).toBe(1)
		})

		it('sem a ação (negociação viva, ou o Gerente), não há botão', () => {
			const html = renderToStaticMarkup(<Cliente {...base} />)
			expect(html).not.toContain('Registrar interesse')
			expect(html).toContain('Unidade em negociação')
			expect(renderToStaticMarkup(<Cliente {...base} unidade={null} />)).not.toContain('Unidade de interesse')
		})
	})

	/** Task 56 e review do Codex na #173: o "Iniciar negociação" da B16 é o botão verde, no cabeçalho e no card. */
	describe('"Iniciar negociação" em verde', () => {
		const base = Padrao.args as ComponentProps<typeof Cliente>
		const verde = /<button[^>]*data-variante="verde"[^>]*>(?:(?!<\/button>).)*Iniciar negociação/

		it('no cabeçalho', () => {
			expect(renderToStaticMarkup(<Cliente {...base} aoAbrirNegociacao={() => {}} />)).toMatch(verde)
		})

		it('no card do próximo passo', () => {
			const html = renderToStaticMarkup(
				<Cliente
					{...base}
					doCorretor
					proximoPasso={{
						titulo: 'Iniciar a negociação',
						detalhe: 'Escolha o imóvel e o andar com o cliente para começar.',
						botao: { rotulo: 'Iniciar negociação', icone: Paperclip, aoClicar: () => {}, variante: 'verde' },
					}}
				/>,
			)
			expect(html).toMatch(verde)
		})
	})
})

/** Task 92 (reunião de 08/10): o WhatsApp do cliente à vista também na D05 do Gerente. */
describe('hub · D05 WhatsApp do cliente para o Gerente', () => {
	it('com o número, o cabeçalho do Gerente tem o WhatsApp do cliente', () => {
		const html = renderToStaticMarkup(
			<Cliente
				{...(Padrao.args as ComponentProps<typeof Cliente>)}
				doGerente
				telefoneParaContato="83991234821"
			/>,
		)

		expect(html).toContain('href="https://wa.me/5583991234821"')
	})

	it('sem o número (a API de antes não o manda ao Gerente), nada', () => {
		const html = renderToStaticMarkup(
			<Cliente {...(Padrao.args as ComponentProps<typeof Cliente>)} doGerente />,
		)

		expect(html).not.toContain('wa.me')
		expect(html).not.toContain('sem telefone cadastrado')
	})
})
