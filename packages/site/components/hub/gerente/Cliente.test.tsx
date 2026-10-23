import { describe, expect, it, mock } from 'bun:test'
import { Paperclip } from 'lucide-react'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes/c1', useRouter: () => ({}) }))
const { Padrao } = await import('./Cliente.stories')
const { Cliente } = await import('./Cliente')
const { DialogoDeAtribuirPreAnalise } = await import('./DialogoDeAtribuirPreAnalise')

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
			expect(html).toContain('Imóvel de interesse')
			expect(vezes(html, 'Registrar interesse')).toBe(1)
			expect(html).not.toContain('Imóvel em negociação')
		})

		it('com a unidade do interesse, o botão vem abaixo dos dados, sob o título que o painel recebe', () => {
			const html = renderToStaticMarkup(
				<Cliente
					{...base}
					unidade={{ ...(base.unidade as NonNullable<typeof base.unidade>), titulo: 'Imóvel de interesse' }}
					aoRegistrarInteresse={() => {}}
				/>,
			)
			expect(html).toContain('Imóvel de interesse')
			expect(html).toContain('Reserva do Vale')
			expect(vezes(html, 'Registrar interesse')).toBe(1)
		})

		it('sem a ação (negociação viva, ou o Gerente), não há botão', () => {
			const html = renderToStaticMarkup(<Cliente {...base} />)
			expect(html).not.toContain('Registrar interesse')
			expect(html).toContain('Imóvel em negociação')
			expect(renderToStaticMarkup(<Cliente {...base} unidade={null} />)).not.toContain('Imóvel de interesse')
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

/** Task 106.5, E-3b: a pré-análise órfã na B16 do Gerente (d2fJ5Q) e a confirmação da atribuição (s9YuJ). */
describe('hub · B16 pré-análise sem correspondente', () => {
	const base = { ...(Padrao.args as ComponentProps<typeof Cliente>), doGerente: true }
	const orfa = {
		correspondentes: [
			{ id: 'a', nome: 'Fernanda Melo', disponivel: true },
			{ id: 'b', nome: 'Rodrigo Caldas', disponivel: false },
		],
		escolhido: 'a',
		aoEscolher: () => {},
		aoAtribuir: () => {},
	}
	const botaoAtribuir = (html: string) => {
		const fim = html.indexOf('Atribuir</button>')
		return html.slice(html.lastIndexOf('<button', fim), fim)
	}

	it('sem a chave (a API de antes, ou sem órfã), não há painel', () => {
		expect(renderToStaticMarkup(<Cliente {...base} />)).not.toContain('Pré-análise sem correspondente')
	})

	it('com a órfã: o título, o texto do desenho, os correspondentes e o indisponível marcado', () => {
		const html = renderToStaticMarkup(<Cliente {...base} preAnaliseOrfa={orfa} />)
		expect(html).toContain('Pré-análise sem correspondente')
		expect(html).toContain(
			'O cliente enviou documentos pelo app e nenhum correspondente estava disponível. Escolha quem faz a pré-análise.',
		)
		expect(html).toContain('Fernanda Melo')
		expect(html).toContain('Rodrigo Caldas')
		expect(vezes(html, '>Indisponível<')).toBe(1)
		expect(html.indexOf('>Indisponível<')).toBeGreaterThan(html.indexOf('Rodrigo Caldas'))
		expect(botaoAtribuir(html)).not.toContain('disabled')
	})

	it('o escolhido é o radio marcado, e o indisponível pode ser escolhido', () => {
		const html = renderToStaticMarkup(<Cliente {...base} preAnaliseOrfa={{ ...orfa, escolhido: 'b' }} />)
		const radio = (valor: string) => html.match(new RegExp(`<input[^>]*value="${valor}"[^>]*>`))?.[0] ?? ''
		expect(radio('b')).toContain('checked')
		expect(radio('a')).not.toContain('checked')
		expect(radio('b')).not.toContain('disabled')
	})

	it('sem correspondente ativo, o "Atribuir" fica desligado, com a dica', () => {
		const html = renderToStaticMarkup(
			<Cliente {...base} preAnaliseOrfa={{ ...orfa, correspondentes: [], escolhido: null }} />,
		)
		expect(botaoAtribuir(html)).toContain('disabled')
		expect(botaoAtribuir(html)).toContain('title="Escolha um correspondente."')
	})

	describe('o diálogo de confirmação', () => {
		const dialogo = (enviando = false) =>
			renderToStaticMarkup(
				<DialogoDeAtribuirPreAnalise
					correspondente="Fernanda Melo"
					cliente="Ana Paula Santos"
					enviando={enviando}
				/>,
			)

		it('os textos do desenho, com "Voltar" e "Atribuir"', () => {
			const html = dialogo()
			expect(html).toContain('Atribuir a pré-análise a Fernanda Melo')
			expect(html).toContain('Ana Paula Santos · documentos enviados pelo app')
			expect(html).toContain(
				'Fernanda Melo passa a cuidar da pré-análise de Ana Paula Santos, com os documentos que esperam.',
			)
			expect(html).toContain('Fernanda Melo recebe um aviso. A troca fica na auditoria.')
			expect(html).toContain('>Voltar<')
		})

		it('enviando, o primário gira sem `disabled` e o Voltar desliga', () => {
			const html = dialogo(true)
			const primario = botaoAtribuir(html)
			expect(primario).toContain('aria-busy="true"')
			expect(primario).not.toContain('disabled=""')
			const voltar = html.slice(
				html.lastIndexOf('<button', html.indexOf('>Voltar<')),
				html.indexOf('>Voltar<'),
			)
			expect(voltar).toContain('disabled')
		})
	})
})
