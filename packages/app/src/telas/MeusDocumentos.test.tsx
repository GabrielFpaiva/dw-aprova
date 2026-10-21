import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ItemDosMeusDocumentos } from '../api/tipos'
import { MeusDocumentos } from './MeusDocumentos'

const nada = () => {}
const ITENS: ItemDosMeusDocumentos[] = [
	{ tipo: 'EXTRATO_BANCARIO', situacao: 'FALTA', documentoId: null, enviaPeloApp: true },
]
const html = (props: Partial<Parameters<typeof MeusDocumentos>[0]> = {}) =>
	renderToStaticMarkup(
		<MeusDocumentos
			itens={ITENS}
			aoVoltar={nada}
			envio={() => <span>Enviar</span>}
			contato={undefined}
			{...props}
		/>,
	)

describe('20.1 · Meus documentos: o pedido do estado civil (task 106, C-D8)', () => {
	it('sem o pedido (chave ausente ou estado civil já declarado): nada do cartão aparece', () => {
		const h = html()
		expect(h).not.toContain('Falta o seu estado civil')
		expect(h).not.toContain('Salvar estado civil')
	})

	it('com o pedido: o cartão vem antes da lista, com o campo em "Escolha" e o botão de salvar', () => {
		const h = html({ estadoCivil: { valor: null, aoMudar: nada, aoSalvar: nada } })
		expect(h).toContain('Falta o seu estado civil')
		expect(h).toContain('É ele que diz qual certidão a sua compra pede.')
		expect(h).toContain('Salvar estado civil')
		expect(h.indexOf('Falta o seu estado civil')).toBeLessThan(h.indexOf('Extrato bancário'))
		for (const rotulo of ['Solteiro(a)', 'Casado(a)', 'União estável', 'Divorciado(a)', 'Viúvo(a)'])
			expect(h).toContain(`>${rotulo}</option>`)
	})

	it('o cartão aparece mesmo com a lista ainda carregando', () => {
		const h = html({ itens: undefined, estadoCivil: { valor: null, aoMudar: nada, aoSalvar: nada } })
		expect(h).toContain('Falta o seu estado civil')
	})

	it('durante o envio: campo e botão só leitura, o botão em andamento, nunca disabled nativo', () => {
		const h = html({ estadoCivil: { valor: 'CASADO', aoMudar: nada, aoSalvar: nada, ocupado: true } })
		const select = /<select[^>]*>/.exec(h)?.[0] ?? ''
		expect(select).toContain('aria-disabled="true"')
		expect(h).toContain('aria-busy="true"')
		// o `disabled` da opção "Escolha" é de `option`; só `select` e `button` contam
		for (const tag of h.match(/<(select|button)[^>]*>/g) ?? []) expect(tag).not.toMatch(/\sdisabled(=|\s|>)/)
	})

	it('o erro do pedido aparece dentro do cartão, em alerta', () => {
		const h = html({
			estadoCivil: { valor: null, aoMudar: nada, aoSalvar: nada },
			erroDoEstadoCivil: 'Escolha o estado civil.',
		})
		expect(h).toContain('role="alert"')
		expect(h).toContain('Escolha o estado civil.')
	})

	/** O 409 relê a jornada e o cartão some: o texto da recusa precisa ficar na tela mesmo assim. */
	it('o erro sem o cartão (o 409 que releu a jornada) aparece solto no topo', () => {
		const h = html({ erroDoEstadoCivil: 'O seu estado civil já foi registrado.' })
		expect(h).not.toContain('Salvar estado civil')
		expect(h).toContain('role="alert"')
		expect(h).toContain('O seu estado civil já foi registrado.')
	})
})
