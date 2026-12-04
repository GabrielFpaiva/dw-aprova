import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MESES_DE_GUARDA } from '../../api/src/atendimento/objects/guarda'
import PaginaDePrivacidade from '../app/(marketing)/privacidade/page'
import { WHATSAPP } from './conteudo'
import { ROTAS_PUBLICAS } from './site'

describe('privacidade do atendimento pelo Instagram (entrega 6)', () => {
	const html = renderToStaticMarkup(createElement(PaginaDePrivacidade))
	const texto = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

	it('é rota pública, com a barra clara e o sentinela do título', () => {
		expect(ROTAS_PUBLICAS).toContain('/privacidade')
		expect(html).toContain('data-tom="claro"')
		expect(html).toContain('data-fim-da-capa')
	})

	it('os prazos são os do código: a guarda da rotina e a resposta ao titular', () => {
		expect(texto).toContain(`fica guardada por ${MESES_DE_GUARDA} meses`)
		// lido do arquivo: o enum importa os aliases da API, que o site não resolve
		const enums = readFileSync(join(import.meta.dir, '../../api/src/titular/enums/index.ts'), 'utf8')
		const prazo = enums.match(/PRAZO_EM_DIAS = (\d+)/)?.[1]
		expect(prazo).toBeString()
		expect(texto).toContain(`responde em até ${prazo} dias`)
	})

	it('nomeia quem recebe os dados fora da DW, com a Anthropic fora do Brasil (spec, "Dados")', () => {
		for (const empresa of ['Meta', 'Supabase', 'Render', 'Resend']) expect(texto).toContain(empresa)
		expect(texto).toMatch(/Anthropic, empresa de inteligência artificial que fica fora do Brasil/)
	})

	it('diz cada dado que a Duda anota', () => {
		for (const dado of [
			'renda',
			'carteira assinada',
			'FGTS',
			'restrição no nome',
			'nome',
			'WhatsApp',
			'anúncio',
		])
			expect(texto).toContain(dado)
	})

	it('a exclusão diz o que sai e o que fica: a conversa sai, o cadastro com o resumo não sai junto', () => {
		expect(html).toContain(`href="${WHATSAPP}"`)
		expect(texto).toContain('a conversa ligada ao seu cadastro é apagada do sistema da DW')
		expect(texto).toContain('não é apagado junto com ela')
		expect(texto).not.toContain('até a exclusão')
	})

	it('a guarda: com a última mensagem sai tudo o que a Duda anotou; o cadastro da equipe não tem prazo (D-32)', () => {
		expect(texto).toContain('Quando a última mensagem sai, o resto da conversa sai junto')
		expect(texto).toMatch(/cadastro que a equipe usa[^.]*continua/)
	})

	it('o cadastro nasce também na passagem para a equipe, com nome e WhatsApp (D-28), e a página diz nos dois lugares', () => {
		const quando = 'a um corretor, ou à equipe depois de você dar o nome e o WhatsApp,'
		expect(texto).toContain(`Quando a Duda passa você ${quando} a equipe recebe`)
		expect(texto).toContain(`Se a Duda passou você ${quando} o cadastro`)
	})

	it('diz que a Anthropic também recebe o anúncio', () => {
		expect(texto).toMatch(/Anthropic[^.]*\. Para escrever as respostas, ela recebe[^.]*anúncio/)
	})
})
