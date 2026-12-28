import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MESES_DE_GUARDA } from '../../api/src/atendimento/objects/guarda'
import PaginaDePrivacidade from '../app/(marketing)/privacidade/page'
import { PRIVACIDADE_VIGENTE } from '../components/privacidade/Privacidade'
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
		expect(texto).toContain(
			`Se você tem cadastro com a equipe, ela responde em até ${prazo} dias os pedidos de cópia, correção, exclusão`,
		)
		// o Hub só registra pedido de cliente ou lead: sem cadastro, não há prazo contado
		expect(texto).toContain(
			'os de quem conversou e não tem cadastro, uma pessoa da equipe responde por onde você pediu',
		)
	})

	it('nomeia quem recebe os dados fora da DW, com a Anthropic fora do Brasil (spec, "Dados")', () => {
		for (const empresa of ['Meta', 'Supabase', 'Render', 'Resend']) expect(texto).toContain(empresa)
		expect(texto).toContain('A Anthropic, empresa de inteligência artificial dos Estados Unidos')
	})

	it('diz que há envio para fora do Brasil, e para onde, sem citar cláusula que ninguém conferiu', () => {
		// toda a conversa passa pela API, na Virgínia: "parte dos dados" diria menos do que acontece
		expect(texto).toContain('Esses dados passam por empresas fora do Brasil')
		expect(texto).toContain('Os dados da conversa passam por empresas fora do Brasil')
		expect(texto).not.toContain('Parte d')
		expect(texto).toMatch(/servidores da Render, nos Estados Unidos/)
		expect(texto).toMatch(/Resend guarda nos Estados Unidos/)
		expect(texto).toMatch(/Anthropic guarda os dados nos Estados Unidos[^.]*Europa, da Ásia e na Austrália/)
		expect(texto).not.toMatch(/cláusula/i)
	})

	it('abre com o resumo, e fecha com a versão e a data, como nos termos', () => {
		expect(texto.indexOf('Em resumo')).toBeLessThan(texto.indexOf('Quem responde você'))
		expect(html).toContain(`data-versao="${PRIVACIDADE_VIGENTE}"`)
		expect(texto).toMatch(new RegExp(`Versão ${PRIVACIDADE_VIGENTE}, de \\d+ de [a-z]+ de \\d{4} *$`))
	})

	it('diz os direitos dos artigos 18 e 20 da LGPD', () => {
		const direitos = texto.slice(texto.indexOf('Seus direitos'), texto.indexOf('Como pedir a exclusão'))
		for (const direito of [
			'artigos 18 e 20',
			'saber se a DW trata',
			'receber uma cópia',
			'corrigir',
			'apagar',
			'com quem a DW compartilhou',
			'se opor',
			'uma pessoa da equipe reveja',
			'ANPD',
		])
			expect(direitos).toContain(direito)
	})

	it('tem o contato de privacidade, sem nome e sem chamar o e-mail de encarregado (D-34)', () => {
		expect(html).toContain('href="mailto:suporte@dwimoveisjp.com.br"')
		expect(texto).toContain('Contato para assuntos de privacidade: suporte@dwimoveisjp.com.br')
		expect(texto).not.toMatch(/encarregad|dispensa|DPO/i)
	})

	it('a cópia traz a conversa ligada ao cadastro (D-33), e diz quanto tempo o arquivo fica', () => {
		expect(texto).not.toContain('ainda não entram na cópia')
		expect(texto).toContain(
			'A cópia traz o cadastro que a equipe usa, com o resumo do que você contou, e a conversa ligada a ele: as mensagens que ainda estão guardadas, o que a Duda anotou, o anúncio, o número da sua conta no Instagram e o nome e o @ do seu perfil.',
		)
		expect(texto).toContain('No arquivo, os emojis aparecem como [emoji].')
		// lido do arquivo, como o prazo da resposta: o enum importa os aliases da API
		const enums = readFileSync(join(import.meta.dir, '../../api/src/titular/enums/index.ts'), 'utf8')
		const guarda = enums.match(/GUARDA_DA_COPIA_DIAS = (\d+)/)?.[1]
		expect(guarda).toBeString()
		expect(texto).toContain(
			`O arquivo da cópia fica no sistema da DW por ${guarda} dias. Depois disso, uma rotina diária o apaga, mesmo que a conversa já tenha sido apagada antes.`,
		)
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

	it('a exclusão diz o que sai e o que fica: a conversa sai; o cadastro sai só de quem ainda não é cliente (D-35)', () => {
		expect(html).toContain(`href="${WHATSAPP}"`)
		expect(texto).toContain('a conversa ligada ao seu cadastro é apagada do sistema da DW')
		expect(texto).toContain('Se você ainda não é cliente da DW, o cadastro que a equipe usa também é apagado')
		// a /excluir-conta promete analisar a exclusão da conta e dos dados de quem é cliente: esta página não nega (Vigia na #421)
		expect(texto).not.toContain('o cadastro fica')
		expect(texto).toContain('Se você já é cliente, o cadastro não sai junto com a conversa')
		expect(texto).toContain('a equipe analisa o que pode ser apagado')
		expect(html).toContain('href="/excluir-conta"')
		expect(texto).toContain('Cliente, aqui, é quem já tem o CPF cadastrado na DW')
		expect(texto).toContain('O registro do pedido e da resposta fica guardado')
		expect(texto).not.toContain('não é apagado junto com ela')
		expect(texto).not.toContain('até a exclusão')
	})

	it('a guarda: com a última mensagem sai tudo o que a Duda anotou; o cadastro de quem não é cliente sai pelo mesmo prazo sem contato (D-32, D-35)', () => {
		expect(texto).toContain('Quando a última mensagem sai, o resto da conversa sai junto')
		expect(texto).toMatch(/cadastro que a equipe usa[^.]*continua/)
		// D-35: LIMPEZA_DE_LEADS=apagar ligada em 18/12, o cadastro de quem não é cliente sai pelo mesmo prazo
		expect(texto).not.toContain('não tem prazo')
		expect(texto).toContain(
			`Se você ainda não é cliente da DW, ele é apagado depois de ${MESES_DE_GUARDA} meses sem contato`,
		)
		// as duas mensagens, os dois cadastros e a conversa anônima do chat, que só sai pelo prazo
		expect(texto.match(/12 meses/g)).toHaveLength(5)
	})

	it('o cadastro nasce também na passagem para a equipe, com nome e WhatsApp (D-28), e a página diz nos dois lugares', () => {
		const quando = 'a um corretor, ou à equipe depois de você dar o nome e o WhatsApp,'
		expect(texto).toContain(`Quando a Duda passa você ${quando} a equipe recebe`)
		expect(texto).toContain(`Se a Duda passou você ${quando} o cadastro`)
	})

	it('diz o que muda no chat do site e do app: sem identificação, o código embaralhado e que a anônima não se acha', () => {
		const chat = texto.slice(texto.indexOf('O que muda no chat'), texto.indexOf('Para que servem'))
		expect(texto).toContain('ou pelo chat da Duda, neste site e no aplicativo')
		for (const trecho of [
			'a Duda não pergunta a sua renda',
			'só uma versão embaralhada dele',
			'até você fechar a aba',
			'No aplicativo, a conversa não fica ligada ao seu cadastro',
			'quando você fecha o aplicativo ou sai da conta',
			'não passam pela Meta',
			'a conversa não fica ligada a ninguém',
			'Ela é apagada sozinha depois de 12 meses',
		])
			expect(chat).toContain(trecho)
		// o que a página afirma é o que o código faz: o hash na API e o armazenamento da aba no site
		const usecase = readFileSync(
			join(import.meta.dir, '../../api/src/atendimento/usecases/ConversarNoChat.ts'),
			'utf8',
		)
		expect(usecase).toContain("createHash('sha256').update(sessao)")
		const doSite = readFileSync(join(import.meta.dir, 'chat.ts'), 'utf8')
		// a conversa vai para a aba; o `localStorage` guarda só que o balão já foi visto
		expect(doSite).toContain('sessionStorage.setItem(CHAVE,')
		expect(doSite).not.toContain('localStorage.setItem(CHAVE,')
	})

	it('diz que a Anthropic também recebe o anúncio', () => {
		expect(texto).toMatch(/Anthropic[^.]*\. Para escrever as respostas, ela recebe[^.]*anúncio/)
	})
})
