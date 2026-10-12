import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeEnvio } from './DialogoDeEnvio'

/** O `<input>` de um campo, pelo placeholder. */
const campo = (html: string, placeholder: string) =>
	html.match(new RegExp(`<input[^>]*placeholder="${placeholder}"[^>]*>`))?.[0] ?? ''

const PROTOCOLO = 'O número que o banco deu ao envio'
const DATA = 'dd/mm/aaaa'

describe('hub · C02 diálogo de envio', () => {
	/**
	 * Review da #129: o `maxLength` nativo corta antes do trim, e um protocolo de 200 caracteres
	 * colado com espaços nas pontas perdia caracteres. O limite é o de `corpoDoEnvio`, depois do trim.
	 */
	it('o protocolo não tem limite bruto no input: quem conta é a validação, depois do trim', () => {
		const html = renderToStaticMarkup(<DialogoDeEnvio banco="CAIXA" protocolo="" data="29/09/2026" />)
		expect(campo(html, PROTOCOLO)).not.toContain('maxLength')
		expect(campo(html, PROTOCOLO)).not.toContain('maxlength')
	})

	/**
	 * Review da #129 (segunda): o `maxLength={10}` da data cortava o valor colado antes da
	 * `mascararData`, e " 29/09/2026 " virava "29/09/20". A máscara já limita a 8 dígitos.
	 */
	it('a data não tem limite bruto no input: quem limita é a máscara', () => {
		const html = renderToStaticMarkup(<DialogoDeEnvio banco="CAIXA" protocolo="" data="29/09/2026" />)
		expect(campo(html, DATA)).not.toContain('maxLength')
		expect(campo(html, DATA)).not.toContain('maxlength')
	})

	/**
	 * Review da #129: com o POST em voo os campos continuavam editáveis, e o erro da API aparecia ao
	 * lado de um valor que não foi o enviado.
	 */
	it('salvando, os campos ficam só de leitura; parado, editáveis', () => {
		const salvando = renderToStaticMarkup(
			<DialogoDeEnvio banco="CAIXA" protocolo="2026-0841" data="29/09/2026" salvando />,
		)
		expect(campo(salvando, PROTOCOLO)).toContain('readOnly')
		expect(campo(salvando, DATA)).toContain('readOnly')

		const parado = renderToStaticMarkup(
			<DialogoDeEnvio banco="CAIXA" protocolo="2026-0841" data="29/09/2026" />,
		)
		expect(campo(parado, PROTOCOLO)).not.toContain('readOnly')
		expect(campo(parado, DATA)).not.toContain('readOnly')
	})
})

/** Task 33: o banco, acima do protocolo, com os nomes por extenso e a Caixa escolhida. */
describe('hub · C02 diálogo de envio · o banco (task 33)', () => {
	const select = (html: string) => html.match(/<select[^>]*>[\s\S]*?<\/select>/)?.[0] ?? ''
	it('o campo Banco vem antes do protocolo, com os cinco bancos e o escolhido', () => {
		const html = renderToStaticMarkup(
			<DialogoDeEnvio banco="BANCO_DO_BRASIL" protocolo="" data="29/09/2026" />,
		)
		expect(html.indexOf('>Banco<')).toBeGreaterThan(-1)
		expect(html.indexOf('>Banco<')).toBeLessThan(html.indexOf('>Protocolo<'))
		const campo = select(html)
		for (const nome of [
			'Caixa Econômica Federal',
			'Banco do Brasil',
			'Bradesco',
			'Itaú Unibanco',
			'Santander',
		])
			expect(campo).toContain(`>${nome}</option>`)
		expect(campo).toContain('<option value="BANCO_DO_BRASIL" selected="">')
	})
	it('o erro do banco aparece no campo dele', () => {
		const html = renderToStaticMarkup(
			<DialogoDeEnvio
				banco=""
				protocolo=""
				data="29/09/2026"
				erroNoCampo={{ campo: 'banco', texto: 'Escolha o banco para onde a documentação foi.' }}
			/>,
		)
		expect(html).toContain('Escolha o banco para onde a documentação foi.')
		expect(select(html)).toContain('aria-invalid="true"')
	})
	/** Como os outros campos (review da #129): salvando não troca, mas não perde o foco, que `disabled` tiraria. */
	/** Review da #245: com a API de antes no ar, o banco não tem para onde ir; o diálogo fica como era. */
	it('sem banco (a API de antes), o diálogo não mostra o campo', () => {
		const html = renderToStaticMarkup(<DialogoDeEnvio banco={null} protocolo="" data="29/09/2026" />)
		expect(html).not.toContain('>Banco<')
		expect(select(html)).toBe('')
		expect(html).toContain('>Protocolo<')
	})
	it('salvando, o banco fica travado sem `disabled`', () => {
		const html = renderToStaticMarkup(
			<DialogoDeEnvio banco="CAIXA" protocolo="1" data="29/09/2026" salvando />,
		)
		expect(select(html)).toContain('aria-disabled="true"')
		expect(select(html)).not.toMatch(/ disabled=/)
	})
})
