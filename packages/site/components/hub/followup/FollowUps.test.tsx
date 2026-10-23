import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { CancelarNegociacao } from '../DialogosDaNegociacao'
import { DialogoDeContato } from './DialogoDeContato'
import { type FollowUpNaLista, FollowUps } from './FollowUps'

const linha = (troca: Partial<FollowUpNaLista> = {}): FollowUpNaLista => ({
	id: 'f1',
	cliente: 'Jéssica Oliveira',
	href: '/dwhub/clientes/c1',
	whatsapp: '83999124477',
	motivo: { rotulo: 'Crédito condicionado', tom: 'warn' },
	condicao: 'Entrada de 20%',
	proximoContato: '30/10/2026',
	situacao: { rotulo: 'Hoje', tom: 'warn' },
	contatos: 0,
	corretor: 'Rodrigo Caldas',
	...troca,
})

const tela = (p: { doGerente?: boolean; followUps?: FollowUpNaLista[]; aoRegistrar?: () => void }) =>
	renderToStaticMarkup(
		<FollowUps
			navbar={{ iniciais: 'RC' }}
			doGerente={p.doGerente ?? false}
			contagem={{ total: p.followUps?.length ?? 1, hoje: 1, atrasados: 0 }}
			followUps={p.followUps ?? [linha()]}
			aoRegistrar={p.aoRegistrar}
		/>,
	)

describe('hub · follow-up mensal (task 71)', () => {
	it('a linha: o nome leva ao cliente, o WhatsApp, o motivo com a condição e o dia com a situação', () => {
		const html = tela({ aoRegistrar: () => {} })
		expect(html).toContain('href="/dwhub/clientes/c1"')
		expect(html).toContain('wa.me/5583999124477')
		expect(html).toContain('title="Entrada de 20%"')
		expect(html).toContain('30/10/2026')
		expect(html).toContain('Registrar contato')
		expect(html).not.toContain('CORRETOR')
	})

	it('o WhatsApp de cada linha leva o nome do cliente (WCAG 2.4.4)', () => {
		const html = tela({
			followUps: [linha(), linha({ id: 'f2', cliente: 'Bruno Alves', whatsapp: '83999000011' })],
		})
		expect(html).toContain('aria-label="WhatsApp de Jéssica Oliveira"')
		expect(html).toContain('aria-label="WhatsApp de Bruno Alves"')
	})

	it('o cliente fora da carteira (o corretor de origem) sai sem link; o Gerente vê a coluna do corretor', () => {
		const html = tela({ doGerente: true, followUps: [linha({ href: null })] })
		expect(html).not.toContain('/dwhub/clientes/c1')
		expect(html).toContain('CORRETOR')
		expect(html).toContain('Rodrigo Caldas')
	})

	it('sem follow-up, a frase de vazio; sem a ação, nenhum "Registrar contato"', () => {
		expect(tela({ followUps: [] })).toContain('Nenhum cliente em follow-up agora.')
		expect(tela({})).not.toContain('Registrar contato</button>')
	})

	it('o diálogo: registrar só com o desfecho escolhido, e girando sem `disabled` enquanto envia', () => {
		const vazio = renderToStaticMarkup(<DialogoDeContato subtitulo="Jéssica" desfecho="" />)
		const primario = vazio.slice(vazio.lastIndexOf('<button', vazio.lastIndexOf('Registrar contato')))
		expect(primario.slice(0, primario.indexOf('>'))).toMatch(/\sdisabled=""/)
		const enviando = renderToStaticMarkup(
			<DialogoDeContato subtitulo="Jéssica" desfecho="PROXIMO" enviando />,
		)
		const botao = enviando.slice(enviando.lastIndexOf('<button', enviando.indexOf('Registrando…')))
		expect(botao).toContain('aria-busy="true"')
		expect(botao.slice(0, botao.indexOf('>'))).not.toMatch(/\sdisabled=""/)
	})

	it('o cancelamento só mostra a marca da parcela com quem a trate: a story da régua fica como o pen', () => {
		const semMarca = renderToStaticMarkup(<CancelarNegociacao subtitulo="Ana" motivo="x" />)
		expect(semMarca).not.toContain('pelo valor da parcela')
		const comMarca = renderToStaticMarkup(
			<CancelarNegociacao subtitulo="Ana" motivo="x" pelaParcela aoMarcarPelaParcela={() => {}} />,
		)
		expect(comMarca).toContain('pelo valor da parcela')
		expect(comMarca).toMatch(/type="checkbox"[^>]*checked=""/)
	})
})
