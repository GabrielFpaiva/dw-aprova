import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MeuFinanciamento, MinhaNegociacao } from '../api/tipos'
import type { EtapaDaLinha } from '../lib/compra'
import { contatoDoCorretor } from '../lib/corretor'
import { INTERESSE_ENVIADO } from '../lib/interesse'
import { MinhaCompraInteresse, MinhaCompraNegociacao, MinhaCompraVazia } from './MinhaCompra'

const NEGOCIACAO: MinhaNegociacao = {
	id: 'n1',
	etapa: 'INICIADA',
	empreendimentoId: null,
	preferenciaAndar: 'TERREO',
	unidadeId: null,
	bloco: null,
	numero: null,
	valor: null,
	corretor: { primeiroNome: 'Ana', whatsapp: null },
	atualizadoEm: null,
}

const FINANCIAMENTO: MeuFinanciamento = {
	situacao: 'EM_ANDAMENTO',
	valorUnidade: '189000.00',
	entrada: '18900.00',
	parcelaEstimada: '620.00',
	atualizadoEm: '2026-10-18T15:00:00.000Z',
}

const negociacao = ({
	corretor = NEGOCIACAO.corretor,
	financiamento = null,
	etapas = [],
}: {
	corretor?: MinhaNegociacao['corretor']
	financiamento?: MeuFinanciamento | null
	etapas?: EtapaDaLinha[]
} = {}) =>
	renderToStaticMarkup(
		<MinhaCompraNegociacao
			aoIr={() => {}}
			negociacao={{ ...NEGOCIACAO, corretor }}
			empreendimento={{ nome: 'Residencial Jardim Sul', bairro: 'Mangabeira', foto: null }}
			financiamento={financiamento}
			etapas={etapas}
			contato={contatoDoCorretor(corretor)}
			aoAbrirDocumentos={() => {}}
		/>,
	)

/** A classe inteira no atributo `class` (sem pegar `bg-green-soft` quando se pede `bg-green`). */
const temClasse = (html: string, classe: string) =>
	new RegExp(`class="[^"]*(?<![\\w-])${classe}(?![\\w-])[^"]*"`).test(html)

/** I5 da revisão do plano: o texto que manda falar com alguém acompanha o botão que a tela oferece. */
describe('20 · a troca de imóvel', () => {
	it('com o WhatsApp do corretor: fale com seu corretor', () => {
		expect(negociacao({ corretor: { primeiroNome: 'Ana', whatsapp: '83999124477' } })).toContain(
			'fale com seu corretor',
		)
	})

	it('sem ele (o botão é o da DW): fale com a DW', () => {
		const pagina = negociacao({ corretor: { primeiroNome: 'Ana', whatsapp: null } })
		expect(pagina).toContain('Para trocar de imóvel, fale com a DW.')
		expect(pagina).not.toContain('fale com seu corretor')
	})
})

/** Task 117: os números moram no cartão do imóvel, separados do prédio por um divisor que só existe com eles. */
describe('20 · o cartão do imóvel', () => {
	it('com a simulação: o prédio, o divisor e os números, nessa ordem', () => {
		const h = negociacao({ financiamento: FINANCIAMENTO })
		expect(h.indexOf('Residencial Jardim Sul')).toBeLessThan(h.indexOf('<hr'))
		expect(h.indexOf('<hr')).toBeLessThan(h.indexOf('Valor do imóvel'))
	})

	it('sem a simulação: nem os números nem o divisor', () => {
		const h = negociacao()
		expect(h).not.toContain('Valor do imóvel')
		expect(h).not.toContain('<hr')
	})
})

/** Task 117: a etapa diz a situação pela cor; o trilho fica verde só depois do que já foi feito. */
describe('20 · as etapas coloridas', () => {
	const ETAPAS: EtapaDaLinha[] = [
		{ titulo: 'Interesse enviado', detalhe: 'Feito', estado: 'feito' },
		{ titulo: 'Documentos', detalhe: 'Falta 1', estado: 'atual' },
		{ titulo: 'Análise do financiamento', detalhe: 'Ainda não começou', estado: 'futuro' },
		{ titulo: 'Assinatura', detalhe: null, estado: 'futuro' },
	]
	// `<li ` com o espaço: o React põe um `<link rel="preload">` da imagem do topo antes de tudo
	const [feito, atual, futuro, ultima] = negociacao({ etapas: ETAPAS }).split('<li ').slice(1)

	it('o ponto: verde no feito, navy com o halo no atual, só o contorno no futuro', () => {
		expect(temClasse(feito, 'bg-green')).toBe(true)
		expect(temClasse(atual, 'bg-navy')).toBe(true)
		expect(temClasse(atual, 'outline-navy-soft')).toBe(true)
		expect(temClasse(futuro, 'border-divider')).toBe(true)
		expect(temClasse(futuro, 'bg-green')).toBe(false)
		expect(temClasse(futuro, 'bg-navy')).toBe(false)
	})

	it('o trilho: verde abaixo do feito, neutro abaixo do atual e do futuro, e nenhum depois da última', () => {
		const trilho = (li: string) => /<span aria-hidden="true" class="([^"]*)"><\/span>/.exec(li)?.[1] ?? ''
		expect(temClasse(`class="${trilho(feito)}"`, 'bg-green')).toBe(true)
		expect(temClasse(`class="${trilho(atual)}"`, 'bg-divider')).toBe(true)
		expect(temClasse(`class="${trilho(futuro)}"`, 'bg-divider')).toBe(true)
		expect(trilho(ultima)).toBe('')
	})

	it('o detalhe na cor da situação', () => {
		const detalhe = (texto: string) =>
			`class="${new RegExp(`<span class="([^"]*)">${texto}</span>`).exec(negociacao({ etapas: ETAPAS }))?.[1] ?? ''}"`
		expect(temClasse(detalhe('Feito'), 'text-green-dark')).toBe(true)
		expect(temClasse(detalhe('Falta 1'), 'text-navy')).toBe(true)
		expect(temClasse(detalhe('Ainda não começou'), 'text-ink-mute')).toBe(true)
	})
})

/** Task 117: as três situações da aba têm o mesmo topo verde, com o título e o corretor de pasta na mão. */
describe('19, 19.1 e 20 · o topo da Minha compra', () => {
	const INTERESSE = {
		empreendimentoId: 'e1',
		empreendimentoNome: 'Residencial Jardim Sul',
		bairro: 'Mangabeira',
		enviadoEm: '2026-10-18T15:00:00.000Z',
	}
	const telas = {
		vazia: renderToStaticMarkup(<MinhaCompraVazia aoIr={() => {}} />),
		carregando: renderToStaticMarkup(<MinhaCompraVazia aoIr={() => {}} carregando />),
		interesse: renderToStaticMarkup(
			<MinhaCompraInteresse aoIr={() => {}} interesse={INTERESSE} foto={null} />,
		),
		negociacao: negociacao(),
	}

	for (const [nome, h] of Object.entries(telas))
		it(`${nome}: o título é o h1, e o mascote é enfeite`, () => {
			expect(h).toMatch(/<h1[^>]*>Minha compra<\/h1>/)
			expect(h).toMatch(/<img[^>]*src="\/mascote\/corretor-pasta.png"[^>]*>/)
			expect(/<img[^>]*src="\/mascote\/corretor-pasta.png"[^>]*>/.exec(h)?.[0]).toContain('alt=""')
			expect(h.match(/<header/g)?.length).toBe(1)
		})

	it('19.1: o prédio e o interesse enviado no mesmo cartão', () => {
		const cartao = /<section[^>]*>([\s\S]*?)<\/section>/.exec(telas.interesse)?.[1] ?? ''
		expect(cartao).toContain('Residencial Jardim Sul')
		expect(cartao).toContain('Interesse enviado em 18/10')
		expect(cartao).toContain(INTERESSE_ENVIADO)
	})

	it('19: o convite e o botão para os apartamentos', () => {
		expect(telas.vazia).toContain('Sua jornada começa quando você encontrar um apartamento')
		expect(telas.vazia).toContain('Ver apartamentos')
		expect(telas.carregando).toContain('Carregando sua compra…')
	})
})
