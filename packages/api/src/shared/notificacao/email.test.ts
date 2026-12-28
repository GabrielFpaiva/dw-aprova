import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { PAPEIS_INTERNOS, Papel } from '@shared/auth/Papel'
import { LOGO_DO_EMAIL } from '@shared/email'
import { caminhoNoHub, emailDaNotificacao, emailDoLembrete, emailDoResumo, TITULOS_NO_RESUMO } from './email'

const ID = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'
const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

/**
 * Anexo B, item 7: todo e-mail levava a `/dwhub/notificacoes`, que não existe (404). O link vai à tela
 * da entidade quando o papel de quem recebe a abre, e ao início do Hub no resto.
 */
describe('o link do e-mail de notificação', () => {
	const hubUrl = process.env.HUB_URL

	beforeEach(() => {
		process.env.HUB_URL = 'https://dwaprova.com.br'
	})

	afterEach(() => {
		if (hubUrl === undefined) delete process.env.HUB_URL
		else process.env.HUB_URL = hubUrl
	})

	it('leva à tela da entidade que o papel de quem recebe abre', () => {
		const alvo = (entidade: string) => ({ entidade, entidadeId: ID, clienteId: CLIENTE })

		expect(caminhoNoHub(alvo('negociacao'), Papel.CORRETOR)).toBe(`/dwhub/negociacoes/${ID}`)
		expect(caminhoNoHub(alvo('negociacao'), Papel.GERENTE)).toBe(`/dwhub/negociacoes/${ID}`)
		expect(caminhoNoHub(alvo('cliente'), Papel.CORRETOR)).toBe(`/dwhub/clientes/${ID}`)
		expect(caminhoNoHub(alvo('cliente'), Papel.GERENTE)).toBe(`/dwhub/clientes/${ID}`)
		// Task 59: a linha do Gerente que ainda diz `DONO` (antes da 0048) leva o link do Gerente.
		expect(caminhoNoHub(alvo('negociacao'), 'DONO')).toBe(`/dwhub/negociacoes/${ID}`)
		expect(caminhoNoHub(alvo('processo_caixa'), Papel.CORRESPONDENTE)).toBe(`/dwhub/financiamentos/${ID}`)
		expect(caminhoNoHub(alvo('documento'), Papel.CORRESPONDENTE)).toBe(`/dwhub/documentos/${ID}`)
		expect(caminhoNoHub(alvo('documento'), Papel.CORRETOR)).toBe(`/dwhub/clientes/${CLIENTE}/documentos`)
		// Task 118: a Gerente dona da carteira recebe o aviso; a lista de documentos é só do corretor, então
		// ela vai à ficha do cliente (`/clientes/:id`, aberta ao Gerente). Sem cliente no alvo, o início.
		expect(caminhoNoHub(alvo('documento'), Papel.GERENTE)).toBe(`/dwhub/clientes/${CLIENTE}`)
		// Task 71: o follow-up leva à lista, onde se registra o contato; o corretor de origem pode não ter o
		// cliente na carteira, e a B16 não abriria.
		expect(caminhoNoHub(alvo('follow_up'), Papel.CORRETOR)).toBe('/dwhub/follow-ups')
		expect(caminhoNoHub(alvo('follow_up'), Papel.GERENTE)).toBe('/dwhub/follow-ups')
		// 130.5: quem espera no Direct está na aba Duda, que é só da Gerente
		expect(caminhoNoHub(alvo('conversa'), Papel.GERENTE)).toBe('/dwhub/leads/duda')
		expect(caminhoNoHub(alvo('conversa'), 'DONO')).toBe('/dwhub/leads/duda')
		expect(caminhoNoHub(alvo('conversa'), Papel.CORRETOR)).toBe('/dwhub')
		// 21/12: a saída da distribuição automática leva à lista de leads, não à carteira (a outra mensagem do `usuario`)
		const pausa = { entidade: 'usuario', entidadeId: ID, clienteId: null, tipo: 'DISTRIBUICAO_PAUSADA' }
		expect(caminhoNoHub(pausa, Papel.CORRETOR)).toBe('/dwhub/leads')
		expect(caminhoNoHub({ ...pausa, tipo: 'CARTEIRA_RECEBIDA' }, Papel.CORRETOR)).toBe('/dwhub/clientes')
		expect(caminhoNoHub(alvo('follow_up'), Papel.CORRESPONDENTE)).toBe('/dwhub')
		// task 63: o envio do lead leva o corretor à B02 e o Gerente à Lista (task 130.1: /dwhub/leads dele é a esteira)
		expect(caminhoNoHub(alvo('lead'), Papel.CORRETOR)).toBe('/dwhub/leads')
		expect(caminhoNoHub(alvo('lead'), Papel.GERENTE)).toBe('/dwhub/leads/lista')
		expect(caminhoNoHub(alvo('lead'), 'DONO')).toBe('/dwhub/leads/lista')
		expect(caminhoNoHub(alvo('lead'), Papel.CORRESPONDENTE)).toBe('/dwhub')
		// task 130.7: o aviso do envio abre a folha daquele lead na B02. A Gerente vai à Lista com o lead: no modo
		// corretor, a Lista a leva à B02 com a query; fora dele, a Lista ignora o `lead`
		const enviado = { ...alvo('lead'), tipo: 'LEAD_ENVIADO' }
		expect(caminhoNoHub(enviado, Papel.CORRETOR)).toBe(`/dwhub/leads?lead=${ID}`)
		expect(caminhoNoHub(enviado, Papel.GERENTE)).toBe(`/dwhub/leads/lista?lead=${ID}`)
		expect(caminhoNoHub(enviado, Papel.CORRESPONDENTE)).toBe('/dwhub')
		// Task 69: a venda pronta para o financeiro leva à fila de quem registra.
		expect(caminhoNoHub(alvo('financeiro'), Papel.FINANCEIRO)).toBe('/dwhub/financeiro')
		expect(caminhoNoHub(alvo('financeiro'), Papel.GERENTE)).toBe('/dwhub/financeiro')
		expect(caminhoNoHub(alvo('financeiro'), Papel.CORRETOR)).toBe('/dwhub')
	})

	it('vai ao início do Hub quando a tela da entidade não é do papel, ou não existe', () => {
		expect(
			caminhoNoHub({ entidade: 'processo_caixa', entidadeId: ID, clienteId: null }, Papel.CORRETOR),
		).toBe('/dwhub')
		expect(caminhoNoHub({ entidade: 'cliente', entidadeId: ID, clienteId: ID }, Papel.CORRESPONDENTE)).toBe(
			'/dwhub',
		)
		expect(caminhoNoHub({ entidade: 'documento', entidadeId: ID, clienteId: null }, Papel.CORRETOR)).toBe(
			'/dwhub',
		)
		expect(caminhoNoHub({ entidade: 'solicitacao', entidadeId: ID, clienteId: CLIENTE }, Papel.GERENTE)).toBe(
			'/dwhub',
		)
	})

	it('a notificação leva à tela, sem prometer a central', () => {
		const { html } = emailDaNotificacao('corretor@dw.com', 'Nova pendência', `/dwhub/negociacoes/${ID}`)

		expect(html).toContain(`href="https://dwaprova.com.br/dwhub/negociacoes/${ID}"`)
		expect(html).not.toContain('/dwhub/notificacoes')
		expect(html.toLowerCase()).not.toContain('central')
	})

	// Task 102.1: o `HUB_URL` com `/dwhub` no fim levava o link a `/dwhub/dwhub/…`, que dá 404.
	it('com HUB_URL terminado em /dwhub, o link não repete o /dwhub', () => {
		process.env.HUB_URL = 'https://dwaprova.com.br/dwhub/'
		const { html } = emailDaNotificacao('corretor@dw.com', 'Nova pendência', `/dwhub/negociacoes/${ID}`)
		expect(html).toContain(`href="https://dwaprova.com.br/dwhub/negociacoes/${ID}"`)
		expect(html).not.toContain('/dwhub/dwhub')
		const resumo = emailDoResumo('corretor@dw.com', ['Nova pendência']).html
		expect(resumo).toContain('href="https://dwaprova.com.br/dwhub"')
		expect(resumo).not.toContain('/dwhub/dwhub')
	})

	it('o resumo do dia leva ao início do Hub, sem prometer a central', () => {
		const { html } = emailDoResumo('corretor@dw.com', ['Nova pendência'])

		expect(html).toContain('href="https://dwaprova.com.br/dwhub"')
		expect(html).not.toContain('/dwhub/notificacoes')
		expect(html.toLowerCase()).not.toContain('central')
	})
})

/**
 * Review dos textos P0: os casos acima afirmam o mapa, não que ele bate com o site. O link do e-mail
 * mora na API, fora do `rotasDoHub.test.ts` do site — foi assim que `/dwhub/notificacoes` saiu 404
 * (anexo B, item 7). Aqui cada caminho que `caminhoNoHub` devolve é cruzado com `app/dwhub` e com o
 * `ExigePapel` da página: rota que não existe, ou que manda o papel de quem recebe para
 * `/dwhub/sem-permissao`, reprova.
 */
describe('o link do e-mail bate com as rotas do site', () => {
	const APP = join(import.meta.dir, '..', '..', '..', '..', 'site', 'app', 'dwhub')

	function paginas(pasta: string): string[] {
		return readdirSync(pasta).flatMap(nome => {
			const caminho = join(pasta, nome)
			if (statSync(caminho).isDirectory()) return paginas(caminho)
			return nome === 'page.tsx' ? [caminho] : []
		})
	}

	/** Cada `page.tsx` como segmentos da URL: grupos `(x)` somem, `[x]` casa qualquer segmento. */
	const rotas = paginas(APP).map(arquivo => ({
		arquivo,
		segmentos: [
			'dwhub',
			...relative(APP, arquivo)
				.split(sep)
				.slice(0, -1)
				.filter(segmento => !/^\(.*\)$/.test(segmento)),
		],
	}))

	function paginaDe(caminho: string): string | undefined {
		const segmentos = caminho.split('/').filter(Boolean)
		return rotas.find(
			rota =>
				rota.segmentos.length === segmentos.length &&
				rota.segmentos.every((parte, i) =>
					/^\[.*\]$/.test(parte) ? segmentos[i] === ID || segmentos[i] === CLIENTE : parte === segmentos[i],
				),
		)?.arquivo
	}

	/** As entidades que uma notificação aponta hoje (`regras.ts`: a do evento ou o `alvo`), e uma estranha. */
	const ENTIDADES = [
		'negociacao',
		'cliente',
		'processo_caixa',
		'documento',
		'interesse',
		'solicitacao',
		'jornada',
		// o envio do lead ao corretor (task 63)
		'lead',
		'financeiro',
		'follow_up',
		'entidade_nova',
	]

	it('a árvore do site foi lida', () => {
		expect(paginaDe('/dwhub')).toBeDefined()
		expect(paginaDe(`/dwhub/negociacoes/${ID}`)).toBeDefined()
		// a central existe desde a task 23; os e-mails continuam levando à tela do aviso, não a ela
		expect(paginaDe('/dwhub/rota-que-nao-existe')).toBeUndefined()
	})

	for (const papel of PAPEIS_INTERNOS)
		for (const entidade of ENTIDADES)
			for (const clienteId of [CLIENTE, null])
				it(`${entidade} para ${papel}${clienteId ? '' : ', sem cliente'}: a rota existe e abre para o papel`, () => {
					const caminho = caminhoNoHub({ entidade, entidadeId: ID, clienteId }, papel)
					const pagina = paginaDe(caminho)

					expect(pagina, caminho).toBeDefined()
					if (caminho === '/dwhub') return
					const exige = /<ExigePapel\s+papeis=\{\[([^\]]*)\]\}/.exec(readFileSync(pagina as string, 'utf8'))
					expect(exige?.[1], `${caminho} sem ExigePapel`).toBeDefined()
					expect(exige?.[1]).toContain(`'${papel}'`)
				})
})

/** Task 119 (B3): resumo, notificação e lembrete no layout da DW, com a versão em texto e nada cru. */
describe('o layout da DW nos e-mails de notificação', () => {
	const hubUrl = process.env.HUB_URL
	const CRU = '<img src=x onerror=alert(1)>'

	beforeEach(() => {
		process.env.HUB_URL = 'https://dwaprova.com.br'
	})

	afterEach(() => {
		if (hubUrl === undefined) delete process.env.HUB_URL
		else process.env.HUB_URL = hubUrl
	})

	it('o resumo lista os títulos escapados, com o botão "Abrir no DW Hub" e o texto por extenso', () => {
		const { html, texto } = emailDoResumo('corretor@dw.com', ['Nova pendência', CRU])

		expect(html).toContain(LOGO_DO_EMAIL)
		expect(html).toContain('<li style="margin:0 0 8px">Nova pendência</li>')
		expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
		expect(html).not.toContain(CRU)
		expect(html).toContain('2 notificações desde o último resumo')
		expect(html).toContain('href="https://dwaprova.com.br/dwhub"')
		expect(html).toContain('>Abrir no DW Hub</a>')
		expect(texto).toContain(`- Nova pendência\n- ${CRU}`)
		expect(texto).toContain('Abrir no DW Hub: https://dwaprova.com.br/dwhub')
	})

	it('o resumo com mais títulos que o teto diz "e mais N"', () => {
		const titulos = Array.from({ length: TITULOS_NO_RESUMO + 3 }, (_, i) => `Aviso ${i}`)
		const { html, texto } = emailDoResumo('corretor@dw.com', titulos)

		expect(html).toContain('e mais 3.')
		expect(texto).toContain('e mais 3.')
		expect(texto).not.toContain(`Aviso ${TITULOS_NO_RESUMO}`)
	})

	it('a notificação escapa o título uma vez só, e leva o botão e o texto', () => {
		const { html, texto } = emailDaNotificacao('corretor@dw.com', `${CRU} & cia`, '/dwhub/clientes?a=1&b=2')

		expect(html).not.toContain(CRU)
		expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; cia</h1>')
		expect(html).toContain('href="https://dwaprova.com.br/dwhub/clientes?a=1&amp;b=2"')
		expect(html).not.toContain('&amp;amp;')
		expect(texto).toContain('Abrir no DW Hub: https://dwaprova.com.br/dwhub/clientes?a=1&b=2')
		expect(html).toContain('>Abrir no DW Hub</a>')
		expect(html).toContain('Você tem uma nova notificação no DW Hub.')
		expect(texto).toContain(CRU)
		expect(texto).toContain('Você tem uma nova notificação no DW Hub.')
		expect(texto).toContain('Abrir no DW Hub: ')
	})

	it('o assunto continua "DW Hub · título" no resumo e na notificação', () => {
		expect(emailDaNotificacao('a@dw.com', 'Interesse novo').assunto).toBe('DW Hub · Interesse novo')
		expect(emailDoResumo('a@dw.com', ['x']).assunto).toBe('DW Hub · Resumo do dia')
	})

	it('o lembrete vai sem botão e sem link, com "fale com seu corretor" no html e no texto', () => {
		const envio = emailDoLembrete(
			'ana@dw.com',
			{ titulo: 'Sua visita é amanhã', corpo: `Às 10h. ${CRU}` },
			'l1',
		)

		expect(envio.assunto).toBe('Sua visita é amanhã')
		expect(envio.idempotencia).toBe('lembrete-l1')
		expect(envio.html).toContain(LOGO_DO_EMAIL)
		expect(envio.html).not.toContain('href')
		expect(envio.html).not.toContain(CRU)
		expect(envio.html).toContain('Qualquer dúvida, fale com seu corretor.')
		expect(envio.texto).toContain('Qualquer dúvida, fale com seu corretor.')
		expect(envio.texto).not.toContain('http://')
	})

	it('o lembrete cujo corpo já manda falar com o corretor não repete a frase', () => {
		const envio = emailDoLembrete(
			'ana@dw.com',
			{ titulo: 'Sua visita é hoje', corpo: 'Chegue cedo. Qualquer dúvida, fale com seu corretor.' },
			'l2',
		)

		expect(envio.html.match(/fale com seu corretor/gi)).toHaveLength(1)
		expect(envio.texto?.match(/fale com seu corretor/gi)).toHaveLength(1)
	})
})

/**
 * P2 do N4 (marca): o e-mail dizia "nova notificação no DW Aprova" e, na linha de baixo, "Abrir no
 * DW Hub". Quem recebe é da equipe, e o que ele abre é o Hub: assunto e corpo dizem "DW Hub".
 */
describe('a marca nos e-mails da equipe', () => {
	it('a notificação e o resumo falam do DW Hub, sem misturar com DW Aprova', () => {
		const notificacao = emailDaNotificacao('corretor@dw.com', 'Interesse novo')
		const resumo = emailDoResumo('corretor@dw.com', ['Interesse novo'])

		for (const email of [notificacao, resumo]) {
			expect(email.assunto.startsWith('DW Hub · ')).toBe(true)
			expect(email.html).not.toContain('DW Aprova')
		}
	})
})
