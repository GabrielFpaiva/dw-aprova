import { describe, expect, it } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
// A regra do telefone da captura vem da própria API: o arquivo só depende do Zod, sem banco nem DI.
import { OrigemDoLead } from '../../api/src/lead/enums/OrigemDoLead'
import { TelefoneComDdiSchema } from '../../api/src/shared/objects/Telefone'
import {
	CONVERSA_DA_CAPTURA,
	capturaLigada,
	corpoDaCaptura,
	enviarCaptura,
	erroDoNome,
	erroDoWhatsApp,
	LINK_MAXIMO,
	MENSAGEM_DA_CAPTURA,
	mascararWhatsApp,
	ORIGENS_DA_API,
	origemDaCaptura,
	origemDoUtm,
	ROTA_DA_CAPTURA,
	seguirParaConversa,
	semDdi,
	TEXTOS_DA_CAPTURA,
	TEXTOS_SEM_CONVERSA,
	validarCaptura,
} from './captura'
import { WHATSAPP } from './conteudo'

const API = join(import.meta.dir, '..', '..', 'api', 'src')

describe('captura · a página só existe com a flag', () => {
	it('desligada por padrão; só "true" liga', () => {
		expect(capturaLigada(undefined)).toBe(false)
		expect(capturaLigada('')).toBe(false)
		expect(capturaLigada('1')).toBe(false)
		expect(capturaLigada('TRUE')).toBe(false)
		expect(capturaLigada('true')).toBe(true)
	})

	it('public/ não sombreia a rota (ver site.test.ts)', () => {
		expect(existsSync(join(import.meta.dir, '..', 'public', ROTA_DA_CAPTURA))).toBe(false)
		expect(existsSync(join(import.meta.dir, '..', 'app', '(marketing)', ROTA_DA_CAPTURA, 'page.tsx'))).toBe(
			true,
		)
	})
})

describe('captura · origem a partir do utm_source', () => {
	it('a lista de origens é o enum da API', () => {
		// Importa o enum (sem dependências) em vez de ler a fonte: um membro fora do formato não some dos dois lados.
		const daApi = Object.values(OrigemDoLead)
		expect(daApi.length).toBeGreaterThan(0)
		expect<string[]>([...ORIGENS_DA_API]).toEqual(daApi as string[])
	})

	it('reconhece os canais, sem caixa, acento nem espaço', () => {
		expect(origemDoUtm('instagram')).toBe('INSTAGRAM')
		expect(origemDoUtm(' Instagram ')).toBe('INSTAGRAM')
		expect(origemDoUtm('ig')).toBe('INSTAGRAM')
		expect(origemDoUtm('facebook')).toBe('FACEBOOK')
		expect(origemDoUtm('FB')).toBe('FACEBOOK')
		expect(origemDoUtm('whatsapp')).toBe('WHATSAPP')
		expect(origemDoUtm('Indicação')).toBe('INDICACAO')
		expect(origemDoUtm('plantao')).toBe('PLANTAO_LOJA')
		expect(origemDoUtm('site')).toBe('SITE')
	})

	it('sem utm_source é SITE; valor desconhecido é OUTRO', () => {
		expect(origemDoUtm(null)).toBe('SITE')
		expect(origemDoUtm('   ')).toBe('SITE')
		expect(origemDoUtm('google')).toBe('OUTRO')
		expect(origemDoUtm('tiktok')).toBe('OUTRO')
	})

	it('todo valor que a página manda está no enum da API', () => {
		for (const fonte of ['instagram', 'fb', 'wa', 'indicacao', 'loja', 'site', 'google', null])
			expect(ORIGENS_DA_API).toContain(origemDoUtm(fonte))
	})
})

describe('captura · o resto da UTM', () => {
	const endereco =
		'https://dwimoveisjp.com.br/contato?utm_source=instagram&utm_campaign=lancamento-out&utm_content=video-1&corretor=ana01'

	it('campanha, anúncio, corretor e a URL inteira como link', () => {
		expect(origemDaCaptura(endereco)).toEqual({
			origem: 'INSTAGRAM',
			campanha: 'lancamento-out',
			anuncio: 'video-1',
			link: endereco,
			corretor: 'ana01',
		})
	})

	it('o que vem em branco não vai', () => {
		const o = origemDaCaptura('https://dwimoveisjp.com.br/contato?utm_campaign=%20&utm_content=&corretor=')
		expect(o).toEqual({
			origem: 'SITE',
			campanha: undefined,
			anuncio: undefined,
			link: 'https://dwimoveisjp.com.br/contato?utm_campaign=%20&utm_content=&corretor=',
			corretor: undefined,
		})
	})

	it('campanha e anúncio acima de 120 são cortados, e não recusam o lead', () => {
		const longo = 'x'.repeat(300)
		const o = origemDaCaptura(`https://dw.com.br/contato?utm_campaign=${longo}&utm_content=${longo}`)
		expect(o.campanha).toHaveLength(120)
		expect(o.anuncio).toHaveLength(120)
	})

	it('código de corretor maior que 16 (nenhum existe) não vai', () => {
		expect(origemDaCaptura('https://dw.com.br/contato?corretor=12345678901234567').corretor).toBeUndefined()
		expect(origemDaCaptura('https://dw.com.br/contato?corretor=1234567890123456').corretor).toBe(
			'1234567890123456',
		)
	})

	it('URL acima de 2000 fica só com o caminho, a UTM e o corretor', () => {
		const o = origemDaCaptura(
			`https://dw.com.br/contato?utm_source=fb&fbclid=${'a'.repeat(2100)}&utm_campaign=c1&corretor=ana01`,
		)
		expect(o.link).toBe('https://dw.com.br/contato?utm_source=fb&utm_campaign=c1&corretor=ana01')
		expect((o.link ?? '').length).toBeLessThanOrEqual(LINK_MAXIMO)
	})

	it('nem o link curto cabe: vai sem link, e o resto da origem segue', () => {
		const o = origemDaCaptura(`https://dw.com.br/contato?utm_source=fb&utm_term=${'a'.repeat(2100)}`)
		expect(o.link).toBeUndefined()
		expect(o.origem).toBe('FACEBOOK')
	})
})

describe('captura · WhatsApp igual ao da API', () => {
	/** O que a API faz com o telefone: o `TelefoneComDdiSchema` que o `CapturarLead` usa. */
	const daApi = (valor: string) => {
		const r = TelefoneComDdiSchema.safeParse(valor)
		return r.success ? r.data : null
	}
	const daPagina = (valor: string) => (erroDoWhatsApp(valor) ? null : semDdi(valor))

	it('as duas aceitam e recusam os mesmos números, e gravam o mesmo', () => {
		for (const valor of [
			'(83) 9 9876-5432',
			'83998765432',
			'8332415432',
			'+55 83 99876-5432',
			'+55 (83) 3241-5432',
			'5583998765432',
			'(55) 99876-5432',
			'(55) 3241-5432',
			'+55 83 99876-54321',
			'839987654321',
			'99876-5432',
			'+1 415 555 0100',
			'',
			'abc',
			'55',
		])
			expect([valor, daPagina(valor)]).toEqual([valor, daApi(valor)])
	})

	it('o corpo leva o número sem máscara e sem DDI', () => {
		const corpo = corpoDaCaptura(
			{ nome: '  Ana Paula  ', whatsapp: '+55 (83) 9 9876-5432' },
			{ origem: 'SITE' },
		)
		expect(corpo).toEqual({ nome: 'Ana Paula', telefone: '83998765432', origem: 'SITE' })
		expect(daApi(corpo.telefone as string)).toBe('83998765432')
	})

	it('o nome segue o schema da API (trim, 2 a 120)', () => {
		const fonte = readFileSync(join(API, 'lead', 'usecases', 'CapturarLead.ts'), 'utf-8')
		expect(fonte).toContain('nome: z.string().trim().min(2).max(120)')
		expect(erroDoNome(' A ')).toBe('Informe seu nome.')
		expect(erroDoNome('Al')).toBeUndefined()
		expect(erroDoNome(` ${'a'.repeat(120)} `)).toBeUndefined()
		expect(erroDoNome('a'.repeat(121))).toBe('Use até 120 caracteres no nome.')
	})
})

describe('captura · máscara', () => {
	it('monta o celular e o fixo enquanto se digita', () => {
		expect(mascararWhatsApp('')).toBe('')
		expect(mascararWhatsApp('8')).toBe('(8')
		expect(mascararWhatsApp('839')).toBe('(83) 9')
		expect(mascararWhatsApp('8332415432')).toBe('(83) 3241-5432')
		expect(mascararWhatsApp('83998765432')).toBe('(83) 9 9876-5432')
	})

	it('o colado com +55 aparece sem o DDI', () => {
		expect(mascararWhatsApp('+55 83 99876-5432')).toBe('(83) 9 9876-5432')
		expect(mascararWhatsApp('+55 83 3241-5432')).toBe('(83) 3241-5432')
	})

	it('não corta o dígito a mais: a pessoa vê, e a validação recusa', () => {
		const mascarado = mascararWhatsApp('+55 83 99876-54321')
		expect(mascarado).toBe('55839987654321')
		expect(erroDoWhatsApp(mascarado)).toBe('Número com dígitos a mais. Confira o WhatsApp.')
	})

	it('o valor mascarado continua valendo o mesmo número', () => {
		for (const valor of ['83998765432', '+55 83 99876-5432', '(55) 99876-5432'])
			expect(semDdi(mascararWhatsApp(valor))).toBe(semDdi(valor))
	})
})

describe('captura · validação', () => {
	it('um erro por campo', () => {
		expect(validarCaptura({ nome: '', whatsapp: '' })).toEqual({
			nome: 'Informe seu nome.',
			whatsapp: 'Informe seu WhatsApp com DDD.',
		})
		expect(validarCaptura({ nome: 'Ana', whatsapp: '(83) 9 9876' })).toEqual({
			whatsapp: 'Número incompleto. Confira o DDD e os dígitos.',
		})
		expect(validarCaptura({ nome: 'Ana', whatsapp: '(83) 9 9876-5432' })).toEqual({})
	})
})

describe('captura · o WhatsApp da DW', () => {
	it('abre o número da barra com a mensagem pronta, sem dado da pessoa', () => {
		const url = new URL(CONVERSA_DA_CAPTURA)
		expect(`${url.origin}${url.pathname}`).toBe(WHATSAPP)
		expect(url.searchParams.get('text')).toBe(MENSAGEM_DA_CAPTURA)
	})
})

describe('captura · envio', () => {
	const corpo = { nome: 'Ana', telefone: '83998765432', origem: 'SITE' }
	const respondendo = (status: number) =>
		(async () => new Response('{}', { status })) as unknown as typeof fetch

	it('manda o POST para a rota da API com o corpo em JSON', async () => {
		const chamadas: [string, RequestInit][] = []
		const buscar = (async (url: string, init: RequestInit) => {
			chamadas.push([url, init])
			return new Response('{"recebido":true}', { status: 201 })
		}) as unknown as typeof fetch
		expect(await enviarCaptura(corpo, { api: 'http://api', buscar })).toBe('recebido')
		expect(chamadas).toHaveLength(1)
		const [url, init] = chamadas[0] as [string, RequestInit]
		expect(url).toBe('http://api/leads/captura')
		expect(init.method).toBe('POST')
		expect(JSON.parse(init.body as string)).toEqual(corpo)
	})

	it('um resultado por resposta', async () => {
		expect(await enviarCaptura(corpo, { api: 'http://api', buscar: respondendo(429) })).toBe('limite')
		expect(await enviarCaptura(corpo, { api: 'http://api', buscar: respondendo(400) })).toBe('recusado')
		expect(await enviarCaptura(corpo, { api: 'http://api', buscar: respondendo(500) })).toBe('falha')
		expect(await enviarCaptura(corpo, { api: 'http://api', buscar: respondendo(200) })).toBe('falha')
		expect(await enviarCaptura(corpo, { api: 'http://api', buscar: respondendo(201) })).toBe('falha')
	})

	it('sem rede, ou sem resposta no prazo, é rede; sem a URL da API, falha', async () => {
		const caindo = (async () => {
			throw new TypeError('Failed to fetch')
		}) as unknown as typeof fetch
		expect(await enviarCaptura(corpo, { api: 'http://api', buscar: caindo })).toBe('rede')
		const parado = ((_: string, init: RequestInit) =>
			new Promise((_resolve, reject) =>
				init.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
			)) as unknown as typeof fetch
		expect(await enviarCaptura(corpo, { api: 'http://api', buscar: parado, esperaMs: 10 })).toBe('rede')
		expect(await enviarCaptura(corpo, { api: '', buscar: respondendo(201) })).toBe('falha')
	})
})

describe('captura · campanha padrão do formulário', () => {
	const v = { nome: 'Ana', whatsapp: '(83) 99999-0000' }
	const sem = 'https://dwimoveisjp.com.br/'
	it('sem utm_campaign, vai a da prop, com origem SITE', () => {
		const c = corpoDaCaptura(v, origemDaCaptura(sem), 'home-acesso-app')
		expect(c.campanha).toBe('home-acesso-app')
		expect(c.origem).toBe('SITE')
	})
	it('utm_campaign da URL prevalece', () => {
		expect(corpoDaCaptura(v, origemDaCaptura(`${sem}?utm_campaign=x`), 'home-acesso-app').campanha).toBe('x')
	})
	it('sem a prop nada muda', () => {
		expect(corpoDaCaptura(v, origemDaCaptura(sem)).campanha).toBeUndefined()
	})
})

describe('captura · seguir para a conversa', () => {
	it('segue por padrão e não segue com semConversa', () => {
		expect(seguirParaConversa()).toBe(true)
		expect(seguirParaConversa(false)).toBe(true)
		expect(seguirParaConversa(true)).toBe(false)
	})
})

describe('captura · textos sem conversa', () => {
	it('não prometem o WhatsApp e o padrão da /contato segue igual', () => {
		expect(TEXTOS_SEM_CONVERSA.acao).toBe('Liberar meu acesso')
		expect(Object.values(TEXTOS_SEM_CONVERSA).join(' ')).not.toMatch(/whatsapp/i)
		expect(TEXTOS_DA_CAPTURA.acao).toBe('Continuar no WhatsApp')
	})
})

describe('captura · o texto de privacidade diz o que a exclusão apaga (D-35)', () => {
	const pagina = readFileSync(
		join(import.meta.dir, '..', 'app', '(campanhas)', 'seu-apartamento', 'page.tsx'),
		'utf8',
	).replace(/\s+/g, ' ')

	it('quem ainda não é cliente tem o cadastro apagado quando o pedido é atendido; o prazo de 12 meses ainda não', () => {
		expect(pagina).toContain(
			'Quando o pedido de exclusão é atendido e você ainda não é cliente da DW, o cadastro é apagado, com as conversas ligadas a ele.',
		)
		// a guarda só apaga com LIMPEZA_DE_LEADS=apagar: até lá, a página não promete prazo
		expect(pagina).not.toMatch(/12 meses/)
	})
})
