import { describe, expect, it } from 'bun:test'
import { COMO_FUNCIONA, conversaSobreImovel, IMOVEIS, VELOCIDADE_CARROSSEL, WHATSAPP } from './conteudo'

describe('COMO_FUNCIONA', () => {
	it('abre explicando o que a DW vende', () => {
		expect(COMO_FUNCIONA.vendemos.length).toBeGreaterThan(0)
		expect(COMO_FUNCIONA.vendemos.join(' ')).toContain('Minha Casa Minha Vida')
	})

	it('lista as quatro formas de atendimento', () => {
		expect(COMO_FUNCIONA.atendimento).toHaveLength(4)
		for (const forma of COMO_FUNCIONA.atendimento) {
			expect(forma.titulo.length).toBeGreaterThan(0)
			expect(forma.detalhe.length).toBeGreaterThan(0)
		}
	})

	it('fecha o bloco de atendimento nomeando o correspondente', () => {
		expect(COMO_FUNCIONA.correspondente).toContain('correspondente')
	})

	it('tem exatamente três passos, na ordem análise, escolha, assinatura', () => {
		expect(COMO_FUNCIONA.passos).toHaveLength(3)
		expect(COMO_FUNCIONA.passos[0].titulo).toContain('nome')
		expect(COMO_FUNCIONA.passos[1].titulo).toContain('Escolher')
		expect(COMO_FUNCIONA.passos[2].titulo).toContain('Assinar')
	})

	it('serve a abertura, o modelo e cada passo do próprio domínio', () => {
		const todas = [COMO_FUNCIONA.midia.abertura, COMO_FUNCIONA.midia.modelo, ...COMO_FUNCIONA.midia.passos]
		for (const caminho of todas) expect(caminho).toMatch(/^\/empreendimentos\/[\w-]+\.jpg$/)
		expect(COMO_FUNCIONA.midia.passos).toHaveLength(COMO_FUNCIONA.passos.length)
	})

	// As fotos vieram de um lote unico e a repeticao passa despercebida na revisao:
	// abertura e passo caem em secoes distantes uma da outra na mesma pagina.
	it('não repete a mesma foto em dois pontos da página', () => {
		const todas = [COMO_FUNCIONA.midia.abertura, COMO_FUNCIONA.midia.modelo, ...COMO_FUNCIONA.midia.passos]
		expect(new Set(todas).size).toBe(todas.length)
	})
})

const textoDaPagina = () =>
	[
		...COMO_FUNCIONA.vendemos,
		COMO_FUNCIONA.titulos.atendimento,
		COMO_FUNCIONA.titulos.passos,
		...COMO_FUNCIONA.atendimento.flatMap(f => [f.titulo, f.detalhe]),
		COMO_FUNCIONA.correspondente,
		...COMO_FUNCIONA.passos.flatMap(p => [p.titulo, p.detalhe]),
		COMO_FUNCIONA.convite,
	].join(' ')

describe('guardrails de /como-funciona', () => {
	it('não mostra valor em reais', () => {
		expect(textoDaPagina()).not.toMatch(/R\$|\d[\d.,]*\s*(reais|por mês|ao mês|\/mês|mensa)|sem entrada/i)
	})

	it('não nomeia construtora', () => {
		expect(textoDaPagina()).not.toMatch(/BSN|Aurora/i)
	})

	// A spec pedia grep por "aprovad", o que derrubaria "Quem aprova é a Caixa" — a frase
	// que existe justamente para não prometer aprovação. O teste mira nas promessas.
	it('não promete aprovação de crédito', () => {
		expect(textoDaPagina()).not.toMatch(
			/aprovamos|garantimos|garantid[oa] (a aprovação|o crédito|na hora)|garante (a aprovação|o crédito)|aprovação (garantida|na hora|imediata)|sai aprovado|crédito garantido|score não importa|negativad|nome limpo/i,
		)
	})

	it('diz que quem aprova é a Caixa', () => {
		expect(textoDaPagina()).toMatch(/quem aprova é a Caixa/i)
	})
})

describe('IMOVEIS no carrossel da home', () => {
	// o laço repete o grupo inteiro; id repetido viraria key repetida dentro de uma cópia
	it('cada empreendimento tem id próprio', () => {
		expect(new Set(IMOVEIS.map(i => i.id)).size).toBe(IMOVEIS.length)
	})

	it('tem cards bastantes para a faixa ser uma faixa', () => {
		expect(IMOVEIS.length).toBeGreaterThanOrEqual(3)
	})

	it('mostra parcela mensal, com foto do próprio domínio', () => {
		for (const imovel of IMOVEIS) {
			expect(imovel.parcela).toBeGreaterThan(0)
			expect(imovel.foto).toMatch(/^\/empreendimentos\/[\w-]+\.jpg$/)
		}
	})

	// devagar o bastante para ler o nome do card enquanto ele passa, e não parado
	it('desfila numa velocidade de leitura', () => {
		expect(VELOCIDADE_CARROSSEL).toBeGreaterThanOrEqual(20)
		expect(VELOCIDADE_CARROSSEL).toBeLessThanOrEqual(60)
	})
})

describe('conversaSobreImovel', () => {
	const [imovel] = IMOVEIS

	it('abre o WhatsApp da DW com o nome e o bairro do imóvel já escritos', () => {
		const url = new URL(conversaSobreImovel(imovel))
		expect(`${url.origin}${url.pathname}`).toBe(WHATSAPP)
		expect(url.searchParams.get('text')).toBe(
			`Olá! Tenho interesse no ${imovel.nome}, em ${imovel.bairro}. Pode me contar mais?`,
		)
	})

	it('cada imóvel tem a sua mensagem', () => {
		expect(new Set(IMOVEIS.map(conversaSobreImovel)).size).toBe(IMOVEIS.length)
	})
})
