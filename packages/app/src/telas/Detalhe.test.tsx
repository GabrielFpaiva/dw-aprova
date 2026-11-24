import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Empreendimento } from '../api/tipos'
import { WHATSAPP_DA_DW } from '../lib/contato'
import { Detalhe } from './Detalhe'

const empreendimento = (valor: string | null, extra: Partial<Empreendimento> = {}): Empreendimento => ({
	id: 'e1',
	nome: 'Residencial Jardim Sul',
	endereco: {
		logradouro: 'Rua A',
		numero: '1',
		bairro: 'Mangabeira',
		cidade: 'João Pessoa',
		uf: 'PB',
		cep: '58000000',
	},
	descricao: '',
	caracteristicas: ['Varanda', 'Elevador'],
	galeria: ['https://fotos/1.jpg', 'https://fotos/2.jpg'],
	galeriaChaves: [],
	publicado: true,
	valor,
	...extra,
})

const html = (e: Empreendimento, faixa?: Parameters<typeof Detalhe>[0]['faixa']) =>
	renderToStaticMarkup(
		<Detalhe empreendimento={e} faixa={faixa} aoVoltar={() => {}} aoTerInteresse={() => {}} />,
	)

describe('16 · Detalhe', () => {
	it('oculta localização ausente e não deixa vírgula no endereço parcial', () => {
		const e = empreendimento(null)
		const parcial = html({ ...e, endereco: { ...e.endereco, cidade: '' } })
		expect(parcial).toContain('>Mangabeira</p>')
		expect(parcial).not.toContain('Mangabeira,')
		const vazio = html({ ...e, endereco: { ...e.endereco, cidade: '', bairro: '' } })
		expect(vazio).not.toContain('> , </p>')
		expect(vazio).not.toContain('text-nota leading-natural"></p>')
		expect(vazio).not.toContain('>, </p>')
	})
	it('a descrição aparece em "Sobre o empreendimento", com as quebras de linha', () => {
		const pagina = html(empreendimento(null, { descricao: 'Perto da praia.\nPiscina e quadra.' }))
		expect(pagina).toContain('Sobre o empreendimento')
		expect(pagina).toMatch(/whitespace-pre-line[^>]*>Perto da praia.\nPiscina e quadra.</)
	})

	it('sem descrição (ou só espaços), a seção "Sobre" some', () => {
		expect(html(empreendimento(null, { descricao: '  ' }))).not.toContain('Sobre o empreendimento')
	})

	it('o endereço completo aparece, com o link do mapa', () => {
		const pagina = html(empreendimento(null))
		expect(pagina).toContain('Rua A, 1 – Mangabeira, João Pessoa/PB')
		expect(pagina).toContain('href="https://www.google.com/maps/search/?api=1&amp;query=')
		expect(pagina).toContain('Ver no mapa')
	})

	it('sem rua, a seção de endereço não repete o bairro que a linha do topo já mostra', () => {
		const e = empreendimento(null)
		const soBairro = { logradouro: '', numero: '', bairro: 'Bessa', cidade: '', uf: '', cep: '' }
		const pagina = html({ ...e, endereco: soBairro })
		expect(pagina).not.toContain('>Endereço<')
		expect(pagina.match(/Bessa/g)?.length).toBe(1)
	})

	it('com poucos dados, o "Tenho interesse" desce ao pé da tela (mt-auto no bloco de baixo)', () => {
		const pagina = html(empreendimento(null, { caracteristicas: [] }))
		expect(pagina).toMatch(/<div class="[^"]*\bmt-auto\b[^"]*"[^>]*>(?:(?!<\/div>).)*Falar com a assistente/s)
	})

	it('o respiro de 26 px sob o botão não divide o elemento com o .pe-seguro, que o zeraria (CSS fora das camadas)', () => {
		const classes = [...html(empreendimento(null)).matchAll(/class="([^"]*)"/g)].map(m => m[1].split(' '))
		expect(classes.some(c => c.includes('pe-seguro') && c.includes('pb-6.5'))).toBe(false)
		expect(classes.some(c => c.includes('pb-6.5'))).toBe(true)
	})

	it('sem endereço nenhum, a seção de endereço some', () => {
		const e = empreendimento(null)
		const vazio = { logradouro: '', numero: '', bairro: '', cidade: '', uf: '', cep: '' }
		const pagina = html({ ...e, endereco: vazio })
		expect(pagina).not.toContain('Ver no mapa')
		expect(pagina).not.toContain('>Endereço<')
	})

	it('mostra o assistente com atalho para o WhatsApp da DW', () => {
		const h = html(empreendimento(null))
		expect(h).toContain('Falar com a assistente da DW no WhatsApp')
		expect(h).toContain(WHATSAPP_DA_DW)
	})

	it('o balão do assistente é um círculo com o rosto do corretor-celular', () => {
		const h = html(empreendimento(null))
		const inicio = h.indexOf(
			'<a ',
			h.lastIndexOf('<a ', h.indexOf('aria-label="Falar com a assistente da DW no WhatsApp"')),
		)
		const balao = h.slice(inicio, h.indexOf('</a>', inicio) + 4)
		const abertura = balao.slice(0, balao.indexOf('>') + 1)
		const img = balao.slice(balao.indexOf('<img'), balao.indexOf('>', balao.indexOf('<img')) + 1)
		expect(abertura).toContain('aria-label="Falar com a assistente da DW no WhatsApp"')
		for (const classe of ['rounded-full', 'overflow-hidden', 'isolate']) {
			expect(abertura.match(/class="([^"]*)"/)?.[1].split(' ')).toContain(classe)
		}
		expect(img).toContain('src="/mascote/corretor-celular.png"')
		const classesImg = img.match(/class="([^"]*)"/)?.[1].split(' ')
		for (const classe of ['object-cover', 'object-top', 'origin-top', 'scale-200']) {
			expect(classesImg).toContain(classe)
		}
	})

	it('o "A partir de" vem do valor do empreendimento (task 93, I2)', () => {
		const h = html(empreendimento('189000.00'))
		expect(h).toContain('A partir de')
		expect(h).toContain('R$ 189.000')
		expect(h).toContain('O valor final depende da sua análise.')
	})

	it('sem valor, o bloco some (e não vira "R$ 0" nem "R$ NaN")', () => {
		const h = html(empreendimento(null))
		expect(h).not.toContain('A partir de')
		expect(h).not.toContain('R$')
	})

	it('quartos e metragem vêm da faixa da vitrine; sem faixa, a linha some', () => {
		expect(
			html(empreendimento(null), { quartos: { de: 2, ate: 2 }, metragem: { de: 45, ate: 45 } }),
		).toContain('2 quartos · 45 m²')
		expect(html(empreendimento(null), { quartos: null, metragem: null })).not.toContain('quartos')
		expect(html(empreendimento(null))).not.toContain('m²')
	})

	it('o condomínio lista as características; sem nenhuma, o bloco some', () => {
		expect(html(empreendimento(null))).toContain('Varanda · Elevador')
		expect(html(empreendimento(null, { caracteristicas: [] }))).not.toContain('No condomínio')
	})

	it('o contador da galeria: "1 / N", e sem foto não há contador', () => {
		expect(html(empreendimento(null))).toContain('1 / 2')
		expect(html(empreendimento(null, { galeria: [] }))).not.toContain(' / ')
	})
})
