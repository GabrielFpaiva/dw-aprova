import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { TipoDeRenda } from './TipoDeRenda'

const nada = () => {}
const html = (props: Partial<Parameters<typeof TipoDeRenda>[0]> = {}) =>
	renderToStaticMarkup(<TipoDeRenda aoEscolher={nada} aoVoltar={nada} {...props} />)

/** Os botões das três opções de renda, cada um com o seu markup (o botão "Voltar" da barra fica de fora). */
const opcoes = (marcado: string) =>
	marcado.split('<button').filter(b => /Com carteira|Sem carteira|As duas/.test(b))

describe('05B · Tipo de renda com o estado civil (task 106, D-11)', () => {
	it('sem a chave na jornada (API de antes): nenhum campo, e as opções valem como hoje', () => {
		const h = html()
		expect(h).not.toContain('Seu estado civil')
		expect(h).not.toContain('Escolha antes')
		expect(opcoes(h)).toHaveLength(3)
		for (const o of opcoes(h)) expect(o).not.toContain('aria-disabled="true"')
	})

	it('sem estado civil escolhido: o campo diz "Escolha", e as três opções ficam aria-disabled com o motivo', () => {
		const h = html({ estadoCivil: { valor: null, aoMudar: nada } })
		expect(h).toContain('Seu estado civil')
		expect(h).toContain('Escolha antes o seu estado civil')
		expect(opcoes(h)).toHaveLength(3)
		for (const o of opcoes(h)) {
			expect(o).toContain('aria-disabled="true"')
			// nunca o `disabled` nativo: ele tira o foco no meio da ação
			expect(o).not.toMatch(/\sdisabled(=|\s|>)/)
		}
	})

	it('o campo traz as cinco opções, com os rótulos do Hub', () => {
		const h = html({ estadoCivil: { valor: null, aoMudar: nada } })
		for (const rotulo of ['Solteiro(a)', 'Casado(a)', 'União estável', 'Divorciado(a)', 'Viúvo(a)'])
			expect(h).toContain(`>${rotulo}</option>`)
	})

	it('com o estado civil escolhido (ou já declarado): vem marcado, sem o aviso, e as opções liberam', () => {
		const h = html({ estadoCivil: { valor: 'SOLTEIRO', aoMudar: nada } })
		expect(h).toMatch(/<option value="SOLTEIRO"[^>]*selected=""[^>]*>Solteiro\(a\)<\/option>/)
		expect(h).not.toContain('Escolha antes')
		for (const o of opcoes(h)) expect(o).not.toContain('aria-disabled="true"')
	})

	it('durante o envio: o campo fica só leitura por aria-disabled, nunca por disabled nativo', () => {
		const h = html({ estadoCivil: { valor: 'CASADO', aoMudar: nada, ocupado: true }, ocupado: 'FORMAL' })
		const select = /<select[^>]*>/.exec(h)?.[0] ?? ''
		expect(select).toContain('aria-disabled="true"')
		expect(select).not.toMatch(/\sdisabled(=|\s|>)/)
	})
})
