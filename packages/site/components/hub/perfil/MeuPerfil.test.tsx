import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/perfil' })
const { MeuPerfil } = await import('./MeuPerfil')

const BASE = {
	iniciais: 'AS',
	nome: 'Ana Souza',
	email: 'ana@dwimoveisjp.com.br',
	papel: 'Correspondente',
	ativo: true,
	whatsapp: '',
	seguranca: <section aria-label="Segurança" />,
}

/** Os blocos da tela, pelo nome acessível, na ordem do HTML (a do celular). */
function blocos(html: string): string[] {
	return [...html.matchAll(/<section[^>]*aria-label="([^"]+)"/g)].map(m => m[1] as string)
}

/** Task 124 (layout A): cabeçalho de identidade e os blocos em grade, na ordem do celular. */
describe('hub · Meu perfil, o layout', () => {
	it('o cabeçalho diz quem é: iniciais, nome, e-mail, papel e a conta ativa', () => {
		const html = renderToStaticMarkup(<MeuPerfil {...BASE} />)

		expect(html).toMatch(
			/<header class="dwhub-entidade">.*>AS<.*Ana Souza.*Ativa.*ana@dwimoveisjp\.com\.br · Correspondente/,
		)
	})

	it('a ordem é Contato, Segurança, Dados profissionais, Minha carteira e Preferências', () => {
		const html = renderToStaticMarkup(
			<MeuPerfil
				{...BASE}
				papel="Corretor"
				dadosProfissionais={{ creci: '12345-F', cpf: '***.982.247-**' }}
				carteira={[{ rotulo: 'Leads em aberto', valor: '4' }]}
				preferencias={<section aria-label="Preferências" />}
			/>,
		)

		expect(blocos(html)).toEqual([
			'Contato',
			'Segurança',
			'Dados profissionais',
			'Minha carteira',
			'Preferências',
		])
	})

	it('os dados profissionais são só de leitura, com o CPF mascarado, e quem muda é o Gerente', () => {
		const html = renderToStaticMarkup(
			<MeuPerfil
				{...BASE}
				papel="Corretor"
				dadosProfissionais={{ creci: '12345-F', cpf: '***.982.247-**' }}
			/>,
		)

		expect(html).toContain('12345-F')
		expect(html).toContain('***.982.247-**')
		expect(html).toContain('Quem muda é o Gerente')
		expect(html).not.toMatch(/<input[^>]*value="12345-F"/)
	})

	it('o corretor sem os dados (de antes do convite com CRECI) vê "Não informado"', () => {
		const html = renderToStaticMarkup(
			<MeuPerfil {...BASE} papel="Corretor" dadosProfissionais={{ creci: null, cpf: null }} />,
		)

		expect(html.split('Não informado')).toHaveLength(3)
	})

	it('sem dados profissionais nem carteira (o financeiro), os blocos não aparecem', () => {
		const html = renderToStaticMarkup(<MeuPerfil {...BASE} papel="Financeiro" />)

		expect(blocos(html)).toEqual(['Contato', 'Segurança'])
	})

	it('a carteira mostra os números do papel', () => {
		const html = renderToStaticMarkup(
			<MeuPerfil
				{...BASE}
				carteira={[
					{ rotulo: 'Leads em aberto', valor: '4' },
					{ rotulo: 'Clientes na carteira', valor: '—' },
				]}
			/>,
		)

		expect(html).toMatch(/Leads em aberto.*>4<.*Clientes na carteira.*>—</)
	})
})

/** Task 92 (reunião de 08/10): quem já tinha conta informa o WhatsApp no perfil, sem obrigar. */
describe('hub · Meu perfil', () => {
	it('mostra nome, e-mail e papel, e o campo do WhatsApp', () => {
		const html = renderToStaticMarkup(<MeuPerfil {...BASE} />)

		expect(html).toContain('Ana Souza')
		expect(html).toContain('ana@dwimoveisjp.com.br')
		expect(html).toContain('Correspondente')
		expect(html).toContain('WhatsApp')
	})

	it('vazio ou pela metade, não deixa salvar', () => {
		for (const whatsapp of ['', '(83) 9 99']) {
			const html = renderToStaticMarkup(<MeuPerfil {...BASE} whatsapp={whatsapp} />)
			expect(html).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Salvar WhatsApp/)
		}
	})

	it('com DDD, deixa salvar', () => {
		const html = renderToStaticMarkup(<MeuPerfil {...BASE} whatsapp="(83) 9 9912-4477" />)

		expect(html).not.toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Salvar WhatsApp/)
	})

	it('o número salvo vira o link do WhatsApp, para conferir', () => {
		const html = renderToStaticMarkup(<MeuPerfil {...BASE} whatsapp="(83) 9 9912-4477" salvo="83999124477" />)

		expect(html).toContain('href="https://wa.me/5583999124477"')
	})

	it('mostra a recusa da API', () => {
		const html = renderToStaticMarkup(<MeuPerfil {...BASE} erro="Não foi possível salvar." />)

		expect(html).toContain('role="alert"')
		expect(html).toContain('Não foi possível salvar.')
	})
})

/**
 * Review da #221 (Codex, P1): o número copiado do WhatsApp vem com o país ("+55 83 99912-4477"). A
 * `mascararTelefone` ficava com os 11 primeiros dígitos, "(55) 8 3999-1244", que passava na validação e
 * gravava o número errado. O campo usa a máscara do aceite do convite, que tira o 55 colado.
 */
describe('hub · Meu perfil, número colado com o país', () => {
	/** O `onChange` do campo WhatsApp, achado na árvore que a tela devolve (a tela não tem hook). */
	function onChangeDoWhatsapp(whatsapp: string): (e: { target: { value: string } }) => void {
		const pilha: unknown[] = [MeuPerfil({ ...BASE, whatsapp, aoMudarWhatsapp: v => recebido.push(v) })]
		while (pilha.length) {
			const no = pilha.pop() as { props?: Record<string, unknown> } | null
			if (!no || typeof no !== 'object') continue
			if (Array.isArray(no)) {
				pilha.push(...no)
				continue
			}
			const props = no.props
			if (!props) continue
			if (props.rotulo === 'WhatsApp' && typeof props.onChange === 'function')
				return props.onChange as (e: { target: { value: string } }) => void
			pilha.push(...Object.values(props))
		}
		throw new Error('campo WhatsApp não encontrado')
	}
	const recebido: string[] = []

	it('tira o 55 da frente ao colar o número com o país', () => {
		recebido.length = 0
		onChangeDoWhatsapp('')({ target: { value: '+55 83 99912-4477' } })

		expect(recebido).toEqual(['(83) 9 9912-4477'])
	})

	it('a tecla a mais no campo cheio com DDD 55 não vira país', () => {
		recebido.length = 0
		onChangeDoWhatsapp('(55) 9 9912-4477')({ target: { value: '(55) 9 9912-44771' } })

		expect(recebido).toEqual(['(55) 9 9912-4477'])
	})
})
