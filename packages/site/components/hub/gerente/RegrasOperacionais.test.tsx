import { describe, expect, it } from 'bun:test'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { percentual, percentualDigitado } from '@/lib/hub/formatar'
import { CampoDaComissao } from './RegrasOperacionais'

/** O `<input>` da árvore que o componente devolve (sem hooks: dá para chamar como função). */
function inputDe(no: ReactNode): ReactElement<{ onChange: (e: { target: { value: string } }) => void }> {
	if (!isValidElement(no)) throw new Error('sem input')
	if (no.type === 'input') return no as ReturnType<typeof inputDe>
	const filhos = (no.props as { children?: ReactNode }).children
	for (const filho of Array.isArray(filhos) ? filhos : [filhos]) {
		try {
			return inputDe(filho)
		} catch {}
	}
	throw new Error('sem input')
}

/** Review da #188: o campo tirava o ponto, e "2.5" virava 25%. */
describe('hub · G05 o campo da comissão', () => {
	const digitar = (texto: string) => {
		let campo = ''
		inputDe(CampoDaComissao({ valor: '', aoMudar: v => (campo = v) })).props.onChange({
			target: { value: texto },
		})
		return campo
	}

	it('o ponto é a casa decimal, como a vírgula: "2.5" é 2,5%', () => {
		expect(digitar('2.5')).toBe('2,5')
		expect(percentual(percentualDigitado(digitar('2.5')) as string)).toBe('2,5%')
		expect(digitar('2,5')).toBe('2,5')
		expect(digitar('5 %')).toBe('5')
	})
})
