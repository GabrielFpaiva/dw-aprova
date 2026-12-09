import { describe, expect, it } from 'bun:test'
import { Children, type ComponentProps, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'
import { type ItemDoMenu, ItensDoMenu, MenuDaLinha } from '../MenuDaLinha'

mockarNavegacao({ pathname: '/dwhub/leads' })
const { Padrao } = await import('./Leads.stories')
const { LeadsDoCorretor: Leads, Liberacao, AcoesDaLinhaDoLead, itensDoMenuDoLead } = await import('./Leads')
const { abaDoCorretor } = await import('./conectadas/LeadsConectada')

type PropsDaB02 = ComponentProps<typeof Leads>

/** O primeiro lead da fila do pen; se a story ficar sem lead o teste diz isso, em vez de quebrar mais adiante. */
function primeiroDe(props: PropsDaB02) {
	const [lead] = props.leads
	if (!lead) throw new Error('a fila do pen ficou sem lead')
	return lead
}

describe('hub · B02 meus leads · origem e observação do "Novo lead"', () => {
	const base = Padrao.args as PropsDaB02
	const primeiro = primeiroDe(base)

	it('a origem aparece junto do nome, e o lead sem origem fica como no pen', () => {
		const semOrigem = renderToStaticMarkup(<Leads {...base} />)
		expect(semOrigem).not.toContain('data-slot="origem-do-lead"')

		const html = renderToStaticMarkup(
			<Leads {...base} leads={[{ ...primeiro, origem: 'Instagram' }, ...base.leads.slice(1)]} />,
		)
		expect(html).toContain('data-slot="origem-do-lead"')
		expect(html).toContain('Instagram')
	})

	it('a B03 mostra a origem e a observação quando o lead tem', () => {
		const liberacao = {
			lead: 'Ana Paula Moreira · CPF •••.318.•••-••',
			explicacao: 'O lead foi bloqueado.',
			motivo: '',
			registro: 'Registro imutável',
		}
		const semDados = renderToStaticMarkup(<Liberacao {...liberacao} />)
		expect(semDados).not.toContain('Observação')
		// sem dado do cadastro, o corpo não rola: fica como no pen (ZcQjY), que está na régua
		expect(semDados).not.toContain('data-rolavel')

		const html = renderToStaticMarkup(
			<Liberacao {...liberacao} origem="Indicação" observacao="Quer 2 quartos, liga depois das 18h" />,
		)
		expect(html).toContain('Origem: Indicação')
		expect(html).toContain('Observação: Quer 2 quartos, liga depois das 18h')
		expect(html).toContain('data-rolavel')
	})
})

/**
 * Re-review da #183: o lead em atendimento sem jornada não tem "Liberar" nem, em `EM_AVALIACAO`,
 * "Registrar". Sem o nome como link, a linha ficava sem ação nenhuma: o nome leva ao cliente.
 */
/** 06/11: o "Novo lead" também na tela de leads, e não só na visão geral (a gerente no celular). */
describe('hub · B02 meus leads · o "Novo lead" na navbar', () => {
	const base = Padrao.args as PropsDaB02

	it('com aoNovoLead, o botão verde "Novo lead" está na navbar; sem ele, não', () => {
		expect(renderToStaticMarkup(<Leads {...base} />)).not.toMatch(
			/data-variante="primario"[^>]*>[\s\S]*?Novo lead/,
		)
		const html = renderToStaticMarkup(<Leads {...base} aoNovoLead={() => {}} />)
		expect(html).toMatch(/data-slot="navbar"[\s\S]*data-variante="primario"[^>]*>[\s\S]*?Novo lead/)
	})
})

describe('hub · B02 meus leads · o nome leva ao cliente', () => {
	const base = Padrao.args as PropsDaB02
	const primeiro = primeiroDe(base)

	it('com cliente, o nome é o link para a tela dele', () => {
		const html = renderToStaticMarkup(
			<Leads
				{...base}
				leads={[{ ...primeiro, podeLiberar: false, contato: null, href: '/dwhub/clientes/c-1' }]}
			/>,
		)
		expect(html).toContain('href="/dwhub/clientes/c-1"')
		expect(html).toMatch(/<a[^>]*href="\/dwhub\/clientes\/c-1"[^>]*>Ana Paula Moreira<\/a>/)
	})

	it('com a origem ao lado, o link continua só no nome', () => {
		const html = renderToStaticMarkup(
			<Leads {...base} leads={[{ ...primeiro, origem: 'Instagram', href: '/dwhub/clientes/c-1' }]} />,
		)
		expect(html).toMatch(/<a[^>]*href="\/dwhub\/clientes\/c-1"[^>]*>Ana Paula Moreira<\/a>/)
		expect(html).toContain('data-slot="origem-do-lead"')
	})

	it('sem cliente, o nome fica sem link', () => {
		const html = renderToStaticMarkup(<Leads {...base} leads={[{ ...primeiro, href: null }]} />)
		expect(html).not.toContain('/dwhub/clientes/')
	})
})

/** Task 63: os envios do Gerente, com aceite em 5 minutos, e o lead da captura na fila. */
describe('hub · B02 · envios do Gerente', () => {
	const base = Padrao.args as PropsDaB02

	it('sem envio, o painel não aparece e a tela fica como no pen', () => {
		expect(renderToStaticMarkup(<Leads {...base} />)).not.toContain('Enviados pelo Gerente')
	})

	it('com envio, o painel mostra quem enviou, o prazo e as duas respostas', () => {
		const html = renderToStaticMarkup(
			<Leads
				{...base}
				enviados={[
					{
						id: 'e1',
						nome: 'Carla',
						origem: 'Instagram',
						enviadoPor: 'Enviado por Marina',
						prazo: 'expira em 4 min',
					},
				]}
			/>,
		)
		expect(html).toContain('Enviados pelo Gerente')
		expect(html).toContain('Enviado por Marina')
		expect(html).toContain('expira em 4 min')
		expect(html).toContain('>Aceitar<')
		expect(html).toContain('>Recusar<')
	})

	it('o lead da captura sai sem link e com o WhatsApp abaixo do nome', () => {
		const primeiro = primeiroDe(base)
		const html = renderToStaticMarkup(
			<Leads {...base} leads={[{ ...primeiro, href: null, whatsapp: '(83) 9 9999-8888', cpf: '—' }]} />,
		)
		expect(html).toContain('WhatsApp (83) 9 9999-8888')
		expect(html).not.toContain('dwhub-celula-link')
	})

	/** Task 92 (reunião de 08/10): o WhatsApp do lead vira o link do contato rápido, em todo lead. */
	it('o WhatsApp do lead é um link para a conversa, também no lead que abre o cliente', () => {
		const primeiro = primeiroDe(base)
		const html = renderToStaticMarkup(
			<Leads {...base} leads={[{ ...primeiro, whatsapp: '(83) 9 9999-8888' }]} />,
		)
		expect(html).toContain('href="https://wa.me/5583999998888"')
		expect(html).toContain('WhatsApp (83) 9 9999-8888')
		if (primeiro.href) expect(html).toContain('dwhub-celula-link')
	})
})

/**
 * Task 101 (item 3) e 125-B4 (C-14, L-3): o "Encerrar" só na linha que a API diz que pode encerrar (ausente conta
 * como não) e só dentro do menu ⋯, em vermelho e por último. O menu fechado não está no HTML: o conteúdo dele sai
 * de `itensDoMenuDoLead` e se confere no `ItensDoMenu` aberto.
 */
describe('hub · B02 · encerrar o lead', () => {
	const base = Padrao.args as PropsDaB02
	const primeiro = primeiroDe(base)
	const encerrar = (html: string) => html.match(/<button[^>]*>Encerrar<\/button>/g) ?? []
	const nada = () => {}
	const acoes = { aoRegistrarContato: nada, aoLiberar: nada, aoInformarCpf: nada, aoEncerrar: nada }
	const menuAberto = (itens: ItemDoMenu[]) =>
		renderToStaticMarkup(
			<ItensDoMenu id="m" rotuladoPor="g" itens={itens} referencias={{ current: [] }} aoEscolher={nada} />,
		)

	it('Encerrar só no menu', () => {
		const html = renderToStaticMarkup(<Leads {...base} />)
		// nenhuma linha tem o botão Encerrar: nem as cinco que podem encerrar, nem a Sem possibilidade
		expect(encerrar(html)).toHaveLength(0)
		// cada linha tem o ⋯, com o nome do lead
		for (const lead of base.leads) expect(html).toContain(`aria-label="Mais ações para ${lead.nome}"`)
		// e o item de perigo é o último do menu das cinco que podem
		for (const lead of base.leads.filter(l => l.podeEncerrar)) {
			const itens = itensDoMenuDoLead(lead, acoes)
			expect(itens.at(-1)).toMatchObject({ id: 'encerrar', rotulo: 'Encerrar', perigo: true })
			expect(itens.filter(item => item.perigo)).toHaveLength(1)
		}
	})

	it('no menu aberto o "Encerrar" é de perigo e vem depois do "Liberar"', () => {
		const html = menuAberto(itensDoMenuDoLead({ ...primeiro, podeEncerrar: true }, acoes))
		expect(html).toMatch(/<button[^>]*data-perigo=""[^>]*>Encerrar</)
		expect(html.indexOf('>Liberar<')).toBeGreaterThan(-1)
		expect(html.indexOf('>Liberar<')).toBeLessThan(html.indexOf('>Encerrar<'))
	})

	it('sem podeEncerrar (a API de antes), o menu fica sem o item', () => {
		const { podeEncerrar: _, ...semCampo } = { ...primeiro, podeEncerrar: true }
		for (const lead of [semCampo, { ...primeiro, podeEncerrar: false }]) {
			expect(itensDoMenuDoLead(lead, acoes).map(item => item.id)).not.toContain('encerrar')
			expect(menuAberto(itensDoMenuDoLead(lead, acoes))).not.toContain('Encerrar')
		}
	})

	it('escolher o item chama o encerramento do lead da linha', () => {
		const chamados: string[] = []
		const itens = itensDoMenuDoLead(primeiro, { ...acoes, aoEncerrar: id => chamados.push(id) })
		itens.find(item => item.id === 'encerrar')?.aoEscolher()
		expect(chamados).toEqual([primeiro.id])
	})

	/** O pen dá 230 à coluna AÇÕES (era 190), com espaço para o terceiro link, na B02, na B03 e na B03.1. */
	it('a coluna AÇÕES tem 230', () => {
		expect(renderToStaticMarkup(<Leads {...base} />)).toContain('--coluna-largura:230px')
	})
})

/**
 * C-16 e D-15: na B02, o contato pendente é âmbar (warn). O vermelho ficou para a urgência, que a leitura
 * do corretor não traz (`vencendoOPrazo`). E a linha tem um botão cheio só: o do contato (L-3).
 */
describe('hub · B02 · o contato pendente é âmbar (C-16, D-15)', () => {
	const base = Padrao.args as PropsDaB02
	const pendentes = base.leads.map(lead => ({
		...lead,
		estado: 'CONTATO_PENDENTE' as const,
		contato: 'Marcar contato realizado',
		podeLiberar: true,
	}))

	it('o selo de contato pendente é warn', () => {
		const html = renderToStaticMarkup(<Leads {...base} leads={pendentes} />)
		const selos = [...html.matchAll(/data-tom="\w+">Contato pendente/g)].map(([selo]) => selo)
		expect(selos).toEqual(pendentes.map(() => 'data-tom="warn">Contato pendente'))
	})

	it('contato pendente tem um botão cheio, o do contato', () => {
		const html = renderToStaticMarkup(<Leads {...base} leads={pendentes} />)
		const linhas = html.split('<tr class="dwhub-tabela-linha"').slice(1)
		expect(linhas).toHaveLength(pendentes.length)
		for (const linha of linhas) {
			const cheios = linha.match(/<button[^>]*data-destaque="true"[^>]*>[^<]*<\/button>/g) ?? []
			expect(cheios).toHaveLength(1)
			expect(cheios[0]).toContain('data-forma="botao"')
			expect(cheios[0]).toContain('>Marcar contato realizado<')
			// o Liberar, que esta linha também pode, fica no menu: não é um segundo botão
			expect(linha).not.toContain('>Liberar<')
		}
	})
})

/** Task 101: o diálogo de Liberar segue o padrão dos diálogos da PR A enquanto envia. */
describe('hub · B03 · liberando', () => {
	const botaoCom = (html: string, texto: string) =>
		(html.match(/<button[\s\S]*?<\/button>/g) ?? []).find(b => b.includes(texto)) ?? ''
	const liberacao = {
		lead: 'Ana Paula Moreira · CPF •••.318.•••-••',
		explicacao: 'O lead foi bloqueado.',
		motivo: 'Comprovou renda.',
		registro: 'Registro imutável',
	}

	it('enviando, o primário gira sem disabled nativo e o Cancelar desliga', () => {
		const html = renderToStaticMarkup(<Liberacao {...liberacao} liberando />)
		const primario = botaoCom(html, 'Liberando…')
		expect(primario).not.toMatch(/\sdisabled=""/)
		expect(primario).toContain('aria-busy="true"')
		expect(primario).toContain('aria-disabled="true"')
		expect(botaoCom(html, 'Cancelar')).toMatch(/\sdisabled=""/)
		expect(html).toMatch(/role="dialog"[^>]*aria-busy="true"|aria-busy="true"[^>]*role="dialog"/)
	})

	it('enviando com o motivo vazio, o primário só gira (sem disabled nativo) e o motivo fica só leitura', () => {
		const html = renderToStaticMarkup(<Liberacao {...liberacao} liberando motivo="" />)
		const primario = botaoCom(html, 'Liberando…')
		expect(primario).toContain('aria-busy="true"')
		expect(primario).not.toMatch(/\sdisabled=""/)
		expect(html).toMatch(/<textarea[^>]*readOnly=""|<textarea[^>]*readonly=""/)
	})

	it('parado, o motivo é editável', () => {
		const html = renderToStaticMarkup(<Liberacao {...liberacao} />)
		expect(html).not.toMatch(/<textarea[^>]*readonly=""/i)
	})

	it('sem motivo, o primário desliga; parado, o Cancelar não', () => {
		const html = renderToStaticMarkup(<Liberacao {...liberacao} motivo="  " />)
		expect(botaoCom(html, 'Liberar continuação')).toMatch(/\sdisabled=""/)
		expect(botaoCom(html, 'Cancelar')).not.toMatch(/\sdisabled=""/)
	})
})

/**
 * Pedido de 04/11: o lead entra sem CPF, e o corretor o completa na linha. Desde a 125-B4 a ação mora no menu ⋯
 * (L-3): não há mais a coluna do CPF onde ela ficava, e na de ações ela empurrava o "Encerrar" para fora do painel
 * a 1440 px (largura-da-b02.spec.ts).
 */
describe('hub · B02 meus leads · informar o CPF', () => {
	const base = Padrao.args as PropsDaB02
	const primeiro = primeiroDe(base)
	const nada = () => {}
	const acoes = { aoRegistrarContato: nada, aoLiberar: nada, aoInformarCpf: nada, aoEncerrar: nada }

	it('a ação é item do menu só na linha que pode, e nunca um botão na linha', () => {
		const rotulos = (lead: typeof primeiro) => itensDoMenuDoLead(lead, acoes).map(item => item.rotulo)
		expect(rotulos(primeiro)).not.toContain('Informar CPF')
		expect(rotulos({ ...primeiro, podeInformarCpf: true })).toContain('Informar CPF')
		// no menu: antes do Encerrar, que é sempre o último (L-3)
		expect(rotulos({ ...primeiro, podeInformarCpf: true }).slice(-2)).toEqual(['Informar CPF', 'Encerrar'])
		expect(
			renderToStaticMarkup(<Leads {...base} leads={[{ ...primeiro, podeInformarCpf: true }]} />),
		).not.toContain('>Informar CPF<')
	})

	it('escolher o item chama o "Informar CPF" do lead da linha', () => {
		const chamados: string[] = []
		const itens = itensDoMenuDoLead(
			{ ...primeiro, podeInformarCpf: true },
			{ ...acoes, aoInformarCpf: id => chamados.push(id) },
		)
		itens.find(item => item.id === 'informar-cpf')?.aoEscolher()
		expect(chamados).toEqual([primeiro.id])
	})

	it('o diálogo abre por cima da lista', () => {
		const html = renderToStaticMarkup(
			<Leads
				{...base}
				vinculo={{ subtitulo: 'Ana · WhatsApp (83) 9 9876-5432', sugestao: null, escolha: 'cpf', cpf: '' }}
			/>,
		)
		expect(html).toContain('Ana · WhatsApp (83) 9 9876-5432')
		expect(html).toContain('na sua carteira')
	})
})

/**
 * 125-B4 (C-14, spec :428): a linha que sai da leitura com o foco no ⋯ ou no menu aberto leva o foco à região da
 * lista. O `MenuDaLinha` já trata isso desde que receba o `focoDeRetorno`; a célula de ação o repassa tal e qual.
 * `AcoesDaLinhaDoLead` é função pura (sem hook): o teste lê o elemento que ela devolve.
 */
describe('hub · B02 meus leads · o foco do menu da linha', () => {
	const primeiro = primeiroDe(Padrao.args as PropsDaB02)
	const nada = () => {}
	const acoes = { aoRegistrarContato: nada, aoLiberar: nada, aoInformarCpf: nada, aoEncerrar: nada }

	function menuDa(celula: ReactElement<{ children?: ReactNode }> | null) {
		const filhos = Children.toArray(celula?.props.children)
		return filhos.find(
			(filho): filho is ReactElement<ComponentProps<typeof MenuDaLinha>> =>
				isValidElement(filho) && filho.type === MenuDaLinha,
		)
	}

	it('o menu da linha recebe a região da lista', () => {
		const regiao = () => null
		const menu = menuDa(
			AcoesDaLinhaDoLead({ lead: primeiro, acoes, registrando: false, focoDeRetorno: regiao }),
		)
		expect(menu).toBeDefined()
		expect(menu?.props.focoDeRetorno).toBe(regiao)
	})

	/**
	 * 125-BC-fix3: o vigia de foco da tela (o `focusin` e o efeito, os mesmos da A02) devolve o foco à região da lista
	 * quando a ação principal troca o botão que o tinha. Ele precisa da região focável: sem o `tabindex="-1"`,
	 * `focus()` não tem efeito e o foco cai no `body`. O vigia em si é DOM (efeito): a prova é a do e2e
	 * (`menu-da-linha-da-b02.spec.ts`).
	 */
	it('a região da lista é focável por script, sem entrar na ordem do Tab', () => {
		const html = renderToStaticMarkup(<Leads {...(Padrao.args as PropsDaB02)} />)
		expect(html).toMatch(/<div class="dwhub-fila-de-leads"[^>]*tabindex="-1"/)
	})
})

/** 125-B4 (C-12, D-7): a coluna CPF sai, e o CPF mascarado vai à 2ª linha do nome, com a origem e o WhatsApp. */
describe('hub · B02 meus leads · a segunda linha do nome', () => {
	const base = Padrao.args as PropsDaB02
	const primeiro = primeiroDe(base)
	const segundaLinha = (html: string) =>
		html.match(/<span data-slot="segunda-linha">.*?<\/span>(?=<\/span><\/td>)/)?.[0] ?? ''

	it('sem coluna CPF, o CPF na segunda linha', () => {
		const html = renderToStaticMarkup(<Leads {...base} />)
		expect(html).not.toMatch(/<th[^>]*>CPF<\/th>/)
		// o cabeçalho é Lead / Motivo / Espera / Situação / ações (C-12)
		const cabecalho = [...html.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map(([, rotulo]) => rotulo)
		expect(cabecalho).toEqual(['LEAD', 'MOTIVO DO BLOQUEIO', 'ESPERA', 'SITUAÇÃO', 'AÇÕES'])
		// o CPF mascarado de cada lead aparece uma vez, na 2ª linha, com o prefixo da D-7
		for (const lead of base.leads) {
			expect(html.split(lead.cpf)).toHaveLength(2)
			expect(html).toContain(`CPF ${lead.cpf}`)
		}
		expect(segundaLinha(html)).toContain('CPF •••.318.•••-••')
	})

	it('a 2ª linha segue a ordem origem · WhatsApp · CPF, e o lead sem CPF não leva o travessão', () => {
		const html = renderToStaticMarkup(
			<Leads
				{...base}
				leads={[
					{ ...primeiro, origem: 'Instagram', whatsapp: '(83) 9 9999-8888' },
					{ ...primeiro, id: 'x', cpf: '—' },
				]}
			/>,
		)
		const [com, sem] = html.match(/<span data-slot="segunda-linha">.*?<\/span><\/span><\/td>/g) ?? []
		expect(com).toMatch(/Instagram.*WhatsApp \(83\) 9 9999-8888.*CPF •••\.318\.•••-••/)
		expect(html).not.toContain('CPF —')
		// sem origem, sem WhatsApp e sem CPF a linha não existe, em vez de uma 2ª linha vazia
		expect(sem).toBeUndefined()
	})

	/**
	 * 125-BC-fix4: a 2ª linha quebra entre as partes, nunca dentro de uma (o CPF partia no hífen a 901 px), e o "·" fica
	 * no fim da parte de antes: nunca abre uma linha (a B04 a 390 px abria uma com "· corresp."). 125-BC-fix5: o
	 * espaço antes do "·" não separa (U+00A0), e a origem, o WhatsApp e o CPF levam `data-parte="inteira"`, que o
	 * CSS deixa em `nowrap`; aqui, o desenho do HTML que ele pede.
	 */
	it('cada parte da 2ª linha vai inteira, e o "·" fica no fim da parte de antes', () => {
		const html = renderToStaticMarkup(
			<Leads {...base} leads={[{ ...primeiro, origem: 'Instagram', whatsapp: '(83) 9 9999-8888' }]} />,
		).replace(/<!-- -->/g, '')
		const [, segunda = ''] =
			html.match(/<span data-slot="segunda-linha">(.*?)<\/span>(?=<\/span><\/td>)/) ?? []
		const partes = [
			...segunda.matchAll(/<span data-parte="inteira">(.*?)<\/span>(?= <span data-parte="inteira">|$)/g),
		].map(([, parte]) => parte as string)
		const texto = (parte: string) => parte.replace(/<[^>]*>/g, '')
		expect(partes.map(texto)).toEqual([
			'Instagram\u{a0}·',
			'WhatsApp (83) 9 9999-8888\u{a0}·',
			'CPF •••.318.•••-••',
		])
		// nada fora das partes além do espaço entre elas: o "·" não fica solto, onde uma quebra de linha o abriria
		expect(segunda).toBe(partes.map(parte => `<span data-parte="inteira">${parte}</span>`).join(' '))
	})
})

/**
 * 125-BC-fix4 (B02 no cartão do celular): a parte que a linha não tem some. A linha recuperada sem contato não deixa
 * a caixa das ações (a célula é vazia, e o cartão a esconde por `td:empty`), e o motivo ausente não vira um "—" numa
 * linha própria do cartão.
 */
describe('hub · B02 meus leads · a parte que a linha não tem', () => {
	const base = Padrao.args as PropsDaB02
	const primeiro = primeiroDe(base)
	const nada = () => {}
	const acoes = { aoRegistrarContato: nada, aoLiberar: nada, aoInformarCpf: nada, aoEncerrar: nada }
	const regiao = () => null
	const celulasDe = (html: string, papel: string) =>
		[...html.matchAll(new RegExp(`<td[^>]*data-papel="${papel}"[^>]*>(.*?)</td>`, 'g'))].map(
			([, celula]) => celula,
		)
	const semAcao = {
		...primeiro,
		id: 'sem-acao',
		estado: 'RECUPERADO' as const,
		podeLiberar: false,
		podeEncerrar: false,
		podeInformarCpf: false,
		contato: null,
	}

	it('a linha sem ação não deixa a caixa das ações', () => {
		// o controle: a linha com ação devolve a célula de ação
		expect(
			AcoesDaLinhaDoLead({ lead: primeiro, acoes, registrando: false, focoDeRetorno: regiao }),
		).not.toBeNull()
		expect(AcoesDaLinhaDoLead({ lead: semAcao, acoes, registrando: false, focoDeRetorno: regiao })).toBeNull()

		const html = renderToStaticMarkup(<Leads {...base} leads={[primeiro, semAcao]} />)
		const [comAcao, vazia, ...resto] = celulasDe(html, 'acao')
		expect(resto).toHaveLength(0)
		expect(comAcao).not.toBe('')
		// a célula é vazia de verdade (`td:empty`): nem a caixa vazia, nem espaço
		expect(vazia).toBe('')
	})

	// que o ⋯ vá à direita no cartão é medido no navegador (`e2e/cartao-do-celular.spec.ts`, "o ⋯ fica à direita no cartão")
	it('o botão e o ⋯ são filhos diretos da célula de ação, como na A02', () => {
		const html = renderToStaticMarkup(<Leads {...base} leads={[primeiro]} />)
		const [celula = ''] = celulasDe(html, 'acao')
		expect(celula).toMatch(
			/^<button[^>]*data-destaque="true"[^>]*>.*<\/button><div class="dwhub-menu-da-linha">/,
		)
		expect(html).not.toContain('dwhub-tabela-acoes')
	})

	it('o motivo ausente não vira traço', () => {
		const lead = (id: string, motivo: string) => ({ ...primeiro, id, motivo })
		const html = renderToStaticMarkup(
			<Leads {...base} leads={[lead('a', 'Restrição no CPF'), lead('b', '—'), lead('c', '')]} />,
		)
		// o controle: o motivo que existe aparece; o que falta (o travessão que a API de antes mandava, ou o vazio) deixa a célula vazia
		expect(celulasDe(html, 'contexto')).toEqual(['Restrição no CPF', '', ''])
	})
})

/** Pedido de 17/11: o lead cadastrado por último ficava na última página. Um clique inverte a lista. */
describe('hub · B02 meus leads · o botão "Mais recentes / Mais antigos"', () => {
	it('aparece só com a ordem (a API que ordena), no fim da barra, depois do "N leads"', () => {
		const padrao = Padrao.args as PropsDaB02
		expect(renderToStaticMarkup(<Leads {...padrao} ordem={undefined} />)).not.toContain(
			'data-slot="ordem-da-lista"',
		)
		const html = renderToStaticMarkup(<Leads {...padrao} />)
		expect(html).toMatch(/data-slot="ordem-da-lista" data-ordem="RECENTES">[\s\S]*?Mais recentes<\/button>/)
		expect(html).toContain('title="Mostrar os mais antigos primeiro"')
		// na barra, e não mais no cabeçalho ao lado do seletor de status (que saiu)
		expect(html).toMatch(
			/data-slot="barra-de-filtros"[\s\S]*?dwhub-barra-de-filtros-total[\s\S]*?data-slot="ordem-da-lista"[\s\S]*?<section class="dwhub-lista-da-tela"/,
		)
		expect(html.match(/<header class="dwhub-cabecalho">[\s\S]*?<\/header>/)?.[0]).not.toContain(
			'data-slot="ordem-da-lista"',
		)
	})

	it('diz a ordem em que a lista está e oferece a outra', () => {
		const html = renderToStaticMarkup(
			<Leads {...(Padrao.args as PropsDaB02)} ordem={{ ordem: 'ANTIGOS', aoTrocar: () => {} }} />,
		)
		expect(html).toMatch(/data-ordem="ANTIGOS">[\s\S]*?Mais antigos<\/button>/)
		expect(html).toContain('title="Mostrar os mais recentes primeiro"')
	})
})

/**
 * 125-D3 (C-22): sai o painel interno "Fila de leads". A região é a do invólucro novo, com o nome da página; o
 * subtítulo do painel vira a nota, e o "Follow-up mensal" vai ao cabeçalho. O painel "Enviados pelo Gerente" não é o
 * que sai.
 */
describe('hub · B02 meus leads · a lista sem o painel interno (125-D3, C-22)', () => {
	const html = renderToStaticMarkup(<Leads {...(Padrao.args as PropsDaB02)} />)
	const cabecalho = html.slice(html.indexOf('<header class="dwhub-cabecalho"'), html.indexOf('</header>'))
	const regiao = html.slice(html.indexOf('<section class="dwhub-lista-da-tela"'))

	it('a região da lista tem o nome da página, e o título repetido do painel saiu', () => {
		expect(html).toContain('<section class="dwhub-lista-da-tela" aria-label="Meus leads"')
		expect(html).not.toContain('Fila de leads')
		expect(regiao).not.toContain('dwhub-painel')
	})

	it('o subtítulo do painel vira a nota da região, com o texto de hoje', () => {
		expect(regiao).toContain(
			'<p class="dwhub-lista-da-tela-nota" data-slot="nota-da-lista">Sua carteira · liberar a continuação não precisa de aprovação</p>',
		)
	})

	it('o "Follow-up mensal" está no cabeçalho da página, e não na lista', () => {
		expect(cabecalho).toContain('href="/dwhub/follow-ups"')
		expect(cabecalho).toContain('Follow-up mensal')
		expect(regiao).not.toContain('Follow-up mensal')
	})

	it('o painel dos envios do Gerente continua, com o título dele', () => {
		const comEnvio = renderToStaticMarkup(
			<Leads
				{...(Padrao.args as PropsDaB02)}
				enviados={[{ id: 'e1', nome: 'Rita Souza', enviadoPor: 'Patrícia', prazo: 'expira em 4 min' }]}
			/>,
		)
		expect(comEnvio).toContain('aria-label="Enviados pelo Gerente"')
		expect(comEnvio).toContain('aria-label="Meus leads"')
	})
})

/**
 * 125-A (D-6, C-4): o seletor "Todos os status" saiu (ele só dava o "Recuperado", que não tinha aba), e a B02 não tem
 * dimensões: a barra é as abas, a busca, o "N leads" e a ordem, sem o botão "Filtrar".
 */
describe('hub · B02 meus leads · a barra de filtros e a aba Recuperado', () => {
	const base = Padrao.args as PropsDaB02

	it('a aba Recuperado abre com ?estado=RECUPERADO', () => {
		const aba = abaDoCorretor(new URLSearchParams('estado=RECUPERADO'))
		expect(aba).toBe('RECUPERADO')
		const html = renderToStaticMarkup(<Leads {...base} abaAtiva={aba} />)
		expect(html).toMatch(/aria-selected="true"[^>]*data-aba="RECUPERADO"[^>]*>Recuperado/)
		// entre "Em avaliação" e "Sem possibilidade"
		expect(html).toMatch(
			/data-aba="EM_AVALIACAO"[\s\S]*data-aba="RECUPERADO"[\s\S]*data-aba="SEM_POSSIBILIDADE"/,
		)
		// e a fila vazia diz de qual aba
		expect(renderToStaticMarkup(<Leads {...base} abaAtiva={aba} leads={[]} />)).toContain(
			'Nenhum lead em &quot;Recuperado&quot;.',
		)
	})

	it('o estado que a fila não conhece cai em Todos', () => {
		expect(abaDoCorretor(new URLSearchParams('estado=INVENTADO'))).toBe('TODOS')
		expect(abaDoCorretor(new URLSearchParams(''))).toBe('TODOS')
	})

	it('sem o "Todos os status" e sem o "Filtrar": a barra é as abas, a busca, o total e a ordem', () => {
		const html = renderToStaticMarkup(<Leads {...base} />)
		expect(html).not.toContain('Todos os status')
		expect(html).not.toContain('Filtrar por status')
		expect(html).not.toContain('data-slot="seletor"')
		expect(html).not.toContain('data-slot="filtrar"')
		expect(html).not.toContain('data-slot="filtros-da-fila"')
		const posicao = (trecho: string) => html.indexOf(trecho)
		expect(posicao('data-slot="barra-de-filtros"')).toBeLessThan(posicao('role="tablist"'))
		expect(posicao('role="tablist"')).toBeLessThan(posicao('placeholder="Buscar lead"'))
		// a lista é a região da 125-D3 (o painel "Fila de leads" saiu)
		expect(posicao('placeholder="Buscar lead"')).toBeLessThan(posicao('<section class="dwhub-lista-da-tela"'))
	})

	it('o "N de M leads": N é o total do recorte, M a contagem da aba; relendo, sem número', () => {
		const total = (extra: Partial<PropsDaB02>) =>
			renderToStaticMarkup(<Leads {...base} {...extra} />).match(
				/<p class="dwhub-barra-de-filtros-total">(.*?)<\/p>/,
			)?.[1]
		expect(total({})).toBe('<strong class="dwhub-barra-de-filtros-numero">8</strong> leads')
		expect(total({ abaAtiva: 'NOVO', total: 1 })).toBe(
			'<strong class="dwhub-barra-de-filtros-numero">1</strong> de 2 leads',
		)
		expect(total({ abaAtiva: 'NOVO', total: 2 })).toBe(
			'<strong class="dwhub-barra-de-filtros-numero">2</strong> leads',
		)
		expect(total({ total: undefined })).toBeUndefined()
	})
})
