import { describe, expect, it } from 'bun:test'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { LIMITE_DO_COMPLEMENTO, LIMITE_DO_TEXTO_DA_RESPOSTA } from '@/lib/hub/pedidoDoTitular'
import {
	ComentarPedido,
	ConfirmarIdentidade,
	PausarPedido,
	RecusarPedido,
	RegistrarPedido,
	ResponderPedido,
} from './DialogosDoPedido'

const desligado = /<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Recusar e responder/

describe('hub · A16.5 recusar pedido: o limite dos campos', () => {
	const base = {
		titular: 'Rafael Menezes',
		motivo: 'IDENTIDADE_NAO_CONFIRMADA' as const,
		complemento: 'Sem documento.',
		texto: 'Não conseguimos confirmar.',
	}

	it('dentro dos limites o primário fica ligado', () => {
		expect(renderToStaticMarkup(<RecusarPedido {...base} />)).not.toMatch(desligado)
	})

	it('complemento acima do limite desliga o primário e avisa no campo', () => {
		const html = renderToStaticMarkup(
			<RecusarPedido {...base} complemento={'a'.repeat(LIMITE_DO_COMPLEMENTO + 1)} />,
		)
		expect(html).toMatch(desligado)
		expect(html).toContain('Passou do limite de 1.000 caracteres')
	})

	it('resposta acima do limite desliga o primário e avisa no campo', () => {
		const html = renderToStaticMarkup(
			<RecusarPedido {...base} texto={'a'.repeat(LIMITE_DO_TEXTO_DA_RESPOSTA + 1)} />,
		)
		expect(html).toMatch(desligado)
		expect(html).toContain('Passou do limite de 5.000 caracteres')
	})

	it('o campo não corta a colagem: sem maxLength nativo', () => {
		expect(renderToStaticMarkup(<RecusarPedido {...base} />)).not.toContain('maxLength')
	})
})

/** A tag de abertura do botão cujo texto é `rotulo`. */
function botao(html: string, rotulo: string): string {
	const achado = html.match(new RegExp(`<button([^>]*)>(?:(?!</button>).)*${rotulo}`))
	if (!achado) throw new Error(`sem o botão ${rotulo}`)
	return achado[1]
}

/**
 * 2ª revisão da PR E (A21): durante o envio o primário fica `carregando` (aria-busy, clique ignorado pelo
 * `Botao`), sem `disabled` nativo: o botão desligado perde o foco no meio da ida (#134).
 */
describe('hub · diálogos do pedido do titular: o primário durante o envio', () => {
	const casos: [string, ReactElement][] = [
		[
			'Registrando…',
			<RegistrarPedido
				key="r"
				registrando
				podeRegistrar
				ajudaDoRecebimento="Quando o titular pediu."
				valores={{
					titular: 'Ana Paula Santos',
					tipo: 'COPIA',
					canal: 'WHATSAPP',
					recebidoEm: '01/10/2026',
					descricao: 'Quer uma cópia dos dados',
				}}
			/>,
		],
		['Confirmando…', <ConfirmarIdentidade key="c" titular="Ana" meio="CONTATO_CADASTRADO" confirmando />],
		[
			'Pausando…',
			<PausarPedido key="p" titular="Ana" texto="Pedimos o documento." aviso="Faltam 13 dias." pausando />,
		],
		[
			'Enviando…',
			<ResponderPedido key="e" titular="Ana" email="ana@exemplo.com" texto="Segue." canal={null} enviando />,
		],
		[
			'Recusando…',
			<RecusarPedido
				key="x"
				titular="Ana"
				motivo="IDENTIDADE_NAO_CONFIRMADA"
				complemento="Sem documento."
				texto="Não conseguimos confirmar."
				recusando
			/>,
		],
		['Comentando…', <ComentarPedido key="m" titular="Ana" texto="Liguei para o titular." comentando />],
	]

	for (const [rotulo, dialogo] of casos) {
		it(`"${rotulo}" tem aria-busy e não tem disabled`, () => {
			const tag = botao(renderToStaticMarkup(dialogo), rotulo)
			expect(tag).toContain('aria-busy="true"')
			expect(tag).not.toMatch(/\sdisabled=/)
		})
	}

	it('o registro que não pode seguir continua desligado', () => {
		const tag = botao(
			renderToStaticMarkup(
				<RegistrarPedido
					podeRegistrar={false}
					ajudaDoRecebimento="Quando o titular pediu."
					valores={{ titular: '', tipo: 'COPIA', canal: 'WHATSAPP', recebidoEm: '', descricao: '' }}
				/>,
			),
			'Registrar pedido',
		)
		expect(tag).toMatch(/\sdisabled=/)
	})
})

describe('hub · A16.4 enviar resposta: a eliminação de um lead sem cliente apaga o lead (D-35)', () => {
	const base = { titular: 'Rafael Menezes', email: null, texto: 'Apagamos.', canal: 'WHATSAPP' as const }
	const aviso = 'Enviar a resposta apaga de vez o cadastro deste lead'

	it('avisa antes, porque não tem volta; nos outros pedidos, não', () => {
		const html = renderToStaticMarkup(<ResponderPedido {...base} apagaOLead />)
		expect(html).toContain(aviso)
		expect(html).toContain('O pedido fica, sem o titular')
		expect(html).toContain(
			'Outros pedidos de eliminação abertos deste lead são respondidos junto, com o mesmo texto.',
		)
		expect(renderToStaticMarkup(<ResponderPedido {...base} />)).not.toContain(aviso)
	})
})
