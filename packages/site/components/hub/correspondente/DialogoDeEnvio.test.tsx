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
		const html = renderToStaticMarkup(<DialogoDeEnvio protocolo="" data="29/09/2026" />)
		expect(campo(html, PROTOCOLO)).not.toContain('maxLength')
		expect(campo(html, PROTOCOLO)).not.toContain('maxlength')
	})

	/**
	 * Review da #129 (segunda): o `maxLength={10}` da data cortava o valor colado antes da
	 * `mascararData`, e " 29/09/2026 " virava "29/09/20". A máscara já limita a 8 dígitos.
	 */
	it('a data não tem limite bruto no input: quem limita é a máscara', () => {
		const html = renderToStaticMarkup(<DialogoDeEnvio protocolo="" data="29/09/2026" />)
		expect(campo(html, DATA)).not.toContain('maxLength')
		expect(campo(html, DATA)).not.toContain('maxlength')
	})

	/**
	 * Review da #129: com o POST em voo os campos continuavam editáveis, e o erro da API aparecia ao
	 * lado de um valor que não foi o enviado.
	 */
	it('salvando, os campos ficam só de leitura; parado, editáveis', () => {
		const salvando = renderToStaticMarkup(<DialogoDeEnvio protocolo="2026-0841" data="29/09/2026" salvando />)
		expect(campo(salvando, PROTOCOLO)).toContain('readOnly')
		expect(campo(salvando, DATA)).toContain('readOnly')

		const parado = renderToStaticMarkup(<DialogoDeEnvio protocolo="2026-0841" data="29/09/2026" />)
		expect(campo(parado, PROTOCOLO)).not.toContain('readOnly')
		expect(campo(parado, DATA)).not.toContain('readOnly')
	})
})
