import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'
import type { DudaProps as Props } from './Duda'

mockarNavegacao({ pathname: '/dwhub/leads/duda' })
const { Cheia, Vazia, Desligada, DesligadaNoServidor, Desligando } = await import('./Duda.stories')
const { Duda } = await import('./Duda')

const desenhar = (args: unknown, mudancas: Partial<Props> = {}) =>
	renderToStaticMarkup(<Duda {...(args as Props)} {...mudancas} />)
const texto = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const html = desenhar(Cheia.args)

/** Task 130.5: a aba Duda da Gerente. */
describe('hub · aba Duda', () => {
	it('mostra os quatro números', () => {
		const numeros = html.match(/<dl class="dwhub-duda-numeros">[\s\S]*?<\/dl>/)?.[0] ?? ''
		expect(texto(numeros).trim()).toBe(
			'Conversas 142 pelo Direct do Instagram Primeira resposta 41 s metade chega antes disso Fora do horário 63 das 18h às 8h Viraram lead 58 41% das conversas',
		)
	})

	it('a legenda soma o total, e cada hora tem o número para o leitor de tela', () => {
		expect(texto(html)).toContain('Fora do horário, 63')
		expect(texto(html)).toContain('Das 8h às 18h, 79')
		expect(html).toContain('title="20h: 11"')
	})

	it('quem espera tem o motivo, o @ uma vez só, o tempo e o "Já resolvi"', () => {
		expect(texto(html)).toMatch(/Nivaldo Costa Quis negociar o valor da entrada @ ?nivaldo\.costa/)
		expect(texto(html).match(/@ ?edson\.r/g)).toHaveLength(2) // o título da linha e o texto do botão
		expect(html.match(/Já resolvi/g)).toHaveLength(5)
		expect(html).toContain('href="https://www.instagram.com/direct/inbox/"')
	})

	it('mês vazio: sem gráfico, sem NaN e sem o botão do Direct', () => {
		const vazia = desenhar(Vazia.args)
		expect(texto(vazia)).toContain('Ninguém falou com a Duda neste mês.')
		expect(texto(vazia)).toContain('Ninguém esperando agora.')
		expect(vazia).not.toMatch(/NaN|Infinity|Responder no Direct/)
	})

	it('a chave diz se a Duda está ligada; desligada no servidor, trava', () => {
		const chave = (args: unknown) =>
			desenhar(args).match(/<label class="dwhub-duda-chave"[\s\S]*?<\/label>/)?.[0] ?? ''
		expect(chave(Cheia.args)).toMatch(/aria-checked="true"[\s\S]*>Duda<\/span>/)
		expect(chave(Cheia.args)).toContain('aria-checked="true"')
		expect(chave(Desligada.args)).toMatch(/aria-checked="false"[\s\S]*>Duda<\/span>/)
		expect(chave(Desligada.args)).not.toContain('disabled=""')
		expect(chave(DesligadaNoServidor.args)).toContain('Duda desligada no servidor')
		expect(chave(DesligadaNoServidor.args)).toContain('aria-checked="false"')
		expect(chave(DesligadaNoServidor.args)).toContain('disabled=""')
	})

	it('desligar pergunta antes', () => {
		expect(texto(desenhar(Desligando.args))).toContain('Desligar a Duda no Direct?')
	})

	it('a aba atual é a Duda', () => {
		expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*>Duda<\/a>/)
	})
})
