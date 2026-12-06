import { describe, expect, it } from 'bun:test'
import type { ComponentProps, ReactElement } from 'react'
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

	it('com o lead saindo, as notas da conversa não dizem o contrário nem mandam vincular (junção com a #419)', () => {
		const html = renderToStaticMarkup(
			<ResponderPedido {...base} apagaOLead conversas={{ ligadas: 0, soltas: 1 }} />,
		)
		expect(html).not.toContain('não apaga nenhum dado')
		expect(html).not.toContain('Os outros dados não são apagados')
		expect(html).not.toContain('vincule o lead')
		expect(html).toContain('1 conversa com o mesmo WhatsApp não está ligada a este lead')
		expect(html).toContain('12 meses depois da última mensagem')
	})
})

describe('hub · A16.4 enviar resposta: a conversa do Instagram na eliminação', () => {
	const base = { titular: 'Rafael Menezes', email: 'rafael@dw.com', texto: 'Apagamos.', canal: null }
	const html = (conversas?: ComponentProps<typeof ResponderPedido>['conversas']) =>
		renderToStaticMarkup(<ResponderPedido {...base} conversas={conversas} />)

	it('com conversa ligada, avisa antes que a resposta a apaga de vez', () => {
		expect(html({ ligadas: 1, soltas: 0 })).toContain('apaga de vez a conversa do titular com a Duda')
		expect(html({ ligadas: 2, soltas: 0 })).toContain('apaga de vez as 2 conversas do titular com a Duda')
	})

	it('sem conversa ligada, diz que a resposta não apaga nada', () => {
		expect(html({ ligadas: 0, soltas: 0 })).toContain('A resposta não apaga nenhum dado')
		expect(html({ ligadas: 0, soltas: 0 })).not.toContain('de vez')
	})

	it('com conversa do mesmo WhatsApp que não está ligada, avisa que ela fica e o que fazer', () => {
		const texto = html({ ligadas: 0, soltas: 1 })
		expect(texto).toContain('1 conversa com o mesmo WhatsApp não está ligada a este titular')
		expect(texto).toContain('vincule o lead')
		expect(html({ ligadas: 1, soltas: 3 })).toContain('3 conversas com o mesmo WhatsApp não estão ligadas')
		expect(html({ ligadas: 1, soltas: 0 })).not.toContain('mesmo WhatsApp')
	})

	it('nos outros pedidos, nada disso', () => {
		expect(html()).not.toContain('Duda')
	})
})
