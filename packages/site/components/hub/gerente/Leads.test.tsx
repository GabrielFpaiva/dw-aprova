import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { corretoresDoEnvio } from '@/lib/hub/envioDoLead'
import { espaco } from '@/lib/hub/escala'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/leads' })
const {
	Padrao,
	FiltradoPorTriagem,
	FiltradoPorEnvioOrigemECredito,
	OrdenadoPorRecentes,
	OrdenadoPorAntigos,
} = await import('./Leads.stories')
const { LeadsParaRecuperar, leadsDoLote } = await import('./Leads')
type LeadNaFilaDoGerente = import('./Leads').LeadNaFilaDoGerente

const props = Padrao.args as ComponentProps<typeof LeadsParaRecuperar>
const html = renderToStaticMarkup(<LeadsParaRecuperar {...props} />)

/** Task 53: a fila de leads do Gerente. */
describe('hub · A02 leads do Gerente', () => {
	it('nem "Registrar", nem "Liberar" (decisão 11)', () => {
		expect(html).not.toContain('Registrar')
		expect(html).not.toContain('Liberar')
	})

	/**
	 * 06/11 (a gerente no celular): o "Novo lead" também aqui, e não só na visão geral, onde a decisão 11
	 * o deixou. Quem cadastra pelo telefone vai à tela de Leads, não acha o botão e cadastra pelo "Novo
	 * cliente", que pede tudo.
	 */
	it('com aoNovoLead, o botão verde "Novo lead" está na navbar; sem ele, não', () => {
		expect(html).not.toContain('Novo lead')
		const comAcao = renderToStaticMarkup(<LeadsParaRecuperar {...props} aoNovoLead={() => {}} />)
		expect(comAcao).toMatch(/data-slot="navbar"[\s\S]*data-variante="primario"[^>]*>[\s\S]*?Novo lead/)
	})

	it('a linha vencendo o prazo tem o selo e a espera em destaque; a do prazo, o selo do estado', () => {
		expect(html.match(/Vencendo o prazo<\/span>/g)).toHaveLength(2)
		expect(html.match(/dwhub-espera-vencida/g)).toHaveLength(2)
		expect(html).toContain('data-tom="warn">Contato pendente')
	})

	/** Task 78 e segunda review da #201: o Gerente chega à A07 pelo menu, não só pela URL. */
	it('o menu do Gerente leva a Financiamentos', () => {
		expect(html).toContain('href="/dwhub/financiamentos"')
	})

	it('a linha leva à A04 do cliente e mostra o corretor da carteira', () => {
		expect(html).toContain('href="/dwhub/clientes/1"')
		expect(html).toContain('Camila Rocha')
	})

	/**
	 * Task 72: os filtros da triagem e da atribuição, fora do pen, só com `filtros` (a API que os aplica):
	 * sem eles o cabeçalho é o da task 53, com o seletor de corretor sozinho.
	 */
	it('os filtros da triagem e da atribuição ficam junto do corretor, e sem eles o cabeçalho é o de antes', () => {
		expect(html).not.toContain('data-slot="filtros-da-fila"')
		expect(html).not.toContain('Filtrar por triagem')
		const comFiltros = renderToStaticMarkup(
			<LeadsParaRecuperar {...(FiltradoPorTriagem.args as ComponentProps<typeof LeadsParaRecuperar>)} />,
		)
		expect(comFiltros).toContain('data-slot="filtros-da-fila"')
		expect(comFiltros).toContain('Não triado')
		expect(comFiltros).toContain('Toda atribuição')
		// o seletor de corretor saiu da A02 (alterações de 01/10)
		expect(comFiltros).not.toContain('Todos os corretores')
	})

	describe('seleção em lote', () => {
		it('só aparece com as ações de lote da tela conectada', () => {
			expect(html).not.toContain('data-slot="acoes-em-lote"')
			const comLote = renderToStaticMarkup(
				<LeadsParaRecuperar {...props} aoDelegarEmLote={() => {}} aoEnviarEmLote={() => {}} />,
			)
			expect(comLote).toContain('data-slot="acoes-em-lote"')
			expect(comLote).toContain('Selecionar')
		})

		const lead = (id: string, extra: Partial<LeadNaFilaDoGerente> = {}): LeadNaFilaDoGerente => ({
			id,
			nome: id,
			href: null,
			cpf: '—',
			corretor: '—',
			espera: '1 d',
			estado: 'NOVO',
			vencendoOPrazo: false,
			...extra,
		})

		const triado = { rotulo: 'Nada consta', tom: 'green' as const, descricao: null }

		it('delega só o marcado ainda não triado e sem delegação, e só com a triagem ligada', () => {
			const leads = [lead('a'), lead('b', { delegadaA: 'Rita' }), lead('c'), lead('d', { triagem: triado })]
			const marcados = new Set(['a', 'b', 'd'])
			expect(leadsDoLote(leads, marcados, true).paraDelegar.map(l => l.id)).toEqual(['a'])
			expect(leadsDoLote(leads, marcados, false).paraDelegar).toEqual([])
		})

		/** Alterações de 06/10: a triagem encerrada tira o "Triar"; a aberta ("Pendente", "Outro") o mantém. */
		it('a triagem encerrada tira o "Triar"; a aberta o mantém', () => {
			const acoes = { aoTriar: () => {}, aoDelegar: () => {}, aoRetomar: () => {} }
			const linha = (extra: Partial<LeadNaFilaDoGerente>) =>
				renderToStaticMarkup(<LeadsParaRecuperar {...props} leads={[lead('x', extra)]} triagem={acoes} />)
			expect(linha({})).toContain('>Triar<')
			expect(linha({ triagem: { ...triado, encerrada: true } })).not.toContain('>Triar<')
			expect(linha({ triagem: { ...triado, encerrada: false } })).toContain('>Triar<')
		})

		/** Task 81: depois da triagem, o "Delegar" da linha some. */
		it('a linha triada não oferece "Delegar"', () => {
			const acoes = { aoTriar: () => {}, aoDelegar: () => {}, aoRetomar: () => {} }
			const linha = (extra: Partial<LeadNaFilaDoGerente>) =>
				renderToStaticMarkup(<LeadsParaRecuperar {...props} leads={[lead('x', extra)]} triagem={acoes} />)
			expect(linha({})).toContain('>Delegar<')
			expect(linha({ triagem: triado })).not.toContain('>Delegar<')
		})

		it('envia só o marcado que tem "Enviar" na linha', () => {
			const leads = [
				lead('a', { acaoDeEnvio: 'Enviar' }),
				lead('b'),
				lead('c', { acaoDeEnvio: 'Redistribuir' }),
			]
			expect(leadsDoLote(leads, new Set(['a', 'b', 'c']), true).paraEnviar.map(l => l.id)).toEqual(['a', 'c'])
		})

		it('ignora o marcado que saiu da lista (outra aba, filtro ou busca)', () => {
			const { paraDelegar, paraEnviar } = leadsDoLote([lead('a')], new Set(['a', 'sumiu']), true)
			expect(paraDelegar.map(l => l.id)).toEqual(['a'])
			expect(paraEnviar).toEqual([])
		})
	})

	/**
	 * Task 95 e o botão de 17/11: a ordem é um botão próprio, ao lado da busca, só com a API que ordena; o
	 * subtítulo diz a ordem. O seletor "Ordenar a fila" saiu dos filtros.
	 */
	it('o botão "Mais recentes / Mais antigos" aparece só com a ordem, e o seletor antigo saiu', () => {
		expect(html).not.toContain('data-slot="ordem-da-lista"')
		const recentes = renderToStaticMarkup(
			<LeadsParaRecuperar {...(OrdenadoPorRecentes.args as ComponentProps<typeof LeadsParaRecuperar>)} />,
		)
		expect(recentes).not.toContain('Ordenar a fila')
		// no fim dos filtros do cabeçalho, onde ficava o seletor: a linha das abas fica como era
		expect(recentes).toMatch(
			/<header class="dwhub-cabecalho">[\s\S]*?Filtrar por crédito[\s\S]*?data-slot="ordem-da-lista"[\s\S]*?<\/header>/,
		)
		expect(recentes).toMatch(
			/data-slot="ordem-da-lista" data-ordem="RECENTES">[\s\S]*?Mais recentes<\/button>/,
		)
		expect(recentes).toContain('title="Mostrar os mais antigos primeiro"')
		expect(recentes).toContain('Mais recentes primeiro')
		const antigos = renderToStaticMarkup(
			<LeadsParaRecuperar {...(OrdenadoPorAntigos.args as ComponentProps<typeof LeadsParaRecuperar>)} />,
		)
		expect(antigos).toMatch(/data-slot="ordem-da-lista" data-ordem="ANTIGOS">[\s\S]*?Mais antigos<\/button>/)
		expect(antigos).toContain('Mais antigos primeiro')
	})

	/** Task 76: origem e crédito só quando a API os aplica; o envio vivo vira selo de aviso. */
	it('os filtros de origem e de crédito aparecem só com os dados, e o envio vivo é um selo', () => {
		expect(html).not.toContain('Filtrar por origem')
		expect(html).not.toContain('Filtrar por crédito')
		const comTudo = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...(FiltradoPorEnvioOrigemECredito.args as ComponentProps<typeof LeadsParaRecuperar>)}
			/>,
		)
		expect(comTudo).toContain('Filtrar por origem')
		expect(comTudo).toContain('Filtrar por crédito')
		expect(comTudo).toContain('Envio expirado')
		expect(comTudo).toContain('data-slot="envio-aguardando"')
		expect(comTudo).toContain('<strong>Aguardando Rafael Lima</strong>')
		expect(comTudo).toContain('Não alterar notificação • 4 min')
		// com o filtro da 72 só, o cabeçalho é o de antes (sem os dois novos)
		const daSetentaEDois = renderToStaticMarkup(
			<LeadsParaRecuperar {...(FiltradoPorTriagem.args as ComponentProps<typeof LeadsParaRecuperar>)} />,
		)
		expect(daSetentaEDois).not.toContain('Filtrar por origem')
	})

	it('o menu do Gerente tem Leads, em destaque nesta tela', () => {
		expect(html).toMatch(
			/href="\/dwhub\/leads"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/dwhub\/leads"/,
		)
	})

	/** A origem do "Novo lead" junto do nome, como na B02; o lead sem origem fica como no pen. */
	it('a origem aparece junto do nome, e sem ela a linha fica como no pen', () => {
		const semOrigem = props.leads.filter(l => !l.origem)
		expect(renderToStaticMarkup(<LeadsParaRecuperar {...props} leads={semOrigem} />)).not.toContain(
			'data-slot="origem-do-lead"',
		)
		const primeiro = props.leads[0]!
		const comOrigem = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} leads={[{ ...primeiro, origem: 'Instagram' }, ...semOrigem.slice(1)]} />,
		)
		expect(comOrigem).toContain('data-slot="origem-do-lead"')
		expect(comOrigem).toContain('Instagram')
	})

	/** Task 60: o lead da página de captura chega antes do CPF e não tem A04 para abrir. */
	it('o lead sem cliente sai com o nome sem link, e a linha não leva a lugar nenhum', () => {
		const primeiro = props.leads[0]!
		const semCliente = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				leads={[
					{ ...primeiro, id: 'captura', nome: 'Carla da Captura', href: null, cpf: '—', corretor: '—' },
				]}
			/>,
		)
		expect(semCliente).toContain('Carla da Captura')
		expect(semCliente).not.toContain('href="/dwhub/clientes/')
	})

	/**
	 * Task 62: a coluna do motivo (sem fonte desde a task 58) virou a da triagem. O selo do resultado, com
	 * quem a triagem está, e as ações: "Retomar" só com a delegação viva, "Delegar" sem ela.
	 */
	it('a coluna TRIAGEM mostra o resultado, a delegação e as ações', () => {
		expect(html).not.toContain('MOTIVO DO BLOQUEIO')
		expect(html).toContain('TRIAGEM')
		expect(html).toContain('data-tom="warn">Pendente')
		expect(html).toContain('title="Dívida pequena no cartão, quer quitar"')
		expect(html).toContain('com Rodrigo Caldas')
		expect(html.match(/>Retomar</g)).toHaveLength(1)
		// "Delegar" só antes da triagem e sem delegação viva (task 81)
		const delegaveis = props.leads.filter(l => !l.triagem && !l.delegadaA).length
		expect(delegaveis).toBeGreaterThan(0)
		expect(delegaveis).toBeLessThan(props.leads.length - 1)
		expect(html.match(/>Delegar</g)).toHaveLength(delegaveis)
		expect(html.match(/>Triar</g)).toHaveLength(props.leads.length)
		expect(html).toContain('Não triado')
	})

	/** Task 79: o lead sem triagem se destaca, num selo, em vez do texto apagado de antes. */
	it('o lead sem triagem vem num selo de destaque', () => {
		expect(html).toContain('data-tom="info">Não triado')
		expect(html).not.toContain('dwhub-triagem-vazia">Não triado')
	})

	it('sem as ações (a API de antes da triagem), a coluna só mostra, sem link', () => {
		const semAcoes = renderToStaticMarkup(<LeadsParaRecuperar {...props} triagem={undefined} />)
		expect(semAcoes).not.toContain('>Triar<')
		expect(semAcoes).not.toContain('>Delegar<')
	})

	it('o lead da captura mostra o WhatsApp junto do nome; o do cliente, não', () => {
		expect(html).toContain('Patrícia da Captura')
		expect(html.match(/wa\.me\/5583999990000/g)).toHaveLength(1)
		expect(html).toContain('aria-label="WhatsApp de Patrícia da Captura"')
	})
})

/** Task 63: o Gerente envia o lead a um corretor, com aceite em 5 minutos. */
describe('hub · A02 · envio ao corretor', () => {
	const primeiro = props.leads[0]!

	it('sem ação em nenhuma linha, a tabela fica como no pen, sem a coluna AÇÕES', () => {
		expect(html).not.toContain('AÇÕES')
	})

	it('com a ação, a coluna aparece; a linha com envio aguardando fica sem ela e diz o prazo', () => {
		const comEnvio = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				leads={[
					{ ...primeiro, id: 'a', corretor: '—', acaoDeEnvio: 'Enviar' },
					{
						...primeiro,
						id: 'b',
						corretor: '—',
						envio: 'Aguardando Rafael Lima · até 14:32',
						acaoDeEnvio: null,
					},
				]}
			/>,
		)
		expect(comEnvio).toContain('AÇÕES')
		expect(comEnvio.match(/>Enviar</g)).toHaveLength(1)
		expect(comEnvio).toContain('data-slot="segunda-linha">Aguardando Rafael Lima · até 14:32')
	})

	it('o diálogo busca e escolhe o corretor; sem escolha, o primário fica desligado', () => {
		const dialogo = {
			titulo: 'Enviar lead',
			subtitulo: 'Ana · sem corretor',
			busca: '',
			opcoes: [
				{ id: 'c1', nome: 'Rafael Lima', email: 'rafael@dw.com.br' },
				{ id: 'c2', nome: 'Márcia Souza', email: 'marcia@dw.com.br' },
			],
			escolhido: null,
			semOpcoes: 'Ninguém mais na equipe pode receber o lead.',
		}
		const aberto = renderToStaticMarkup(<LeadsParaRecuperar {...props} envio={dialogo} />)
		expect(aberto).toContain('role="dialog"')
		expect(aberto).toContain('Rafael Lima · rafael@dw.com.br')
		expect(aberto).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*Enviar lead/)
		expect(aberto).toContain('5 minutos para aceitar')

		const escolhido = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...dialogo, escolhido: 'c2' }} />,
		)
		expect(escolhido).toContain('data-escolhida="true"')
		const vazio = renderToStaticMarkup(<LeadsParaRecuperar {...props} envio={{ ...dialogo, opcoes: [] }} />)
		expect(vazio).toContain('Ninguém mais na equipe pode receber o lead.')
	})

	/** Task 118: a gerente se escolhe; o rodapé deixa de falar dos 5 minutos de um corretor. */
	it('"Você (Nome)" em primeiro; escolhida, o rodapé diz que o lead é dela na hora (único e lote)', () => {
		const dialogo = {
			titulo: 'Enviar lead',
			subtitulo: 'Ana · sem corretor',
			busca: '',
			opcoes: [
				{ id: 'g', nome: 'Você (Gabriela Pires)', email: 'gabriela@dw.com.br', voce: true },
				{ id: 'c1', nome: 'Rafael Lima', email: 'rafael@dw.com.br' },
			],
			escolhido: null,
			semOpcoes: 'Ninguém mais na equipe pode receber o lead.',
		}
		const aberto = renderToStaticMarkup(<LeadsParaRecuperar {...props} envio={dialogo} />)
		expect(aberto.indexOf('Você (Gabriela Pires) · gabriela@dw.com.br')).toBeGreaterThan(-1)
		expect(aberto.indexOf('Você (Gabriela Pires)')).toBeLessThan(aberto.indexOf('Rafael Lima · '))
		expect(aberto).toContain('5 minutos para aceitar')

		const aSi = renderToStaticMarkup(<LeadsParaRecuperar {...props} envio={{ ...dialogo, escolhido: 'g' }} />)
		expect(aSi).toContain('O lead passa a ser seu na hora.')
		expect(aSi).not.toContain('5 minutos')
		const lote = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...dialogo, escolhido: 'g', emLote: true }} />,
		)
		expect(lote).toContain('Os leads passam a ser seus na hora.')
		const outro = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...dialogo, escolhido: 'c1' }} />,
		)
		expect(outro).toContain('5 minutos para aceitar')
	})

	/**
	 * Review da task 118: a escolha que saiu das opções numa releitura (500 pós-commit com a própria, que já é a
	 * responsável; `CORRETOR_INVALIDO` com o corretor que sumiu) não deixa o primário armado.
	 */
	it('escolhido fora das opções: o primário fica desligado, nos dois casos', () => {
		const base = {
			titulo: 'Redistribuir lead',
			subtitulo: 'Ana · hoje com Gabriela Pires',
			busca: '',
			semOpcoes: 'Ninguém mais na equipe pode receber o lead.',
		}
		const primario = (html: string) => /<button[^>]*disabled=""[^>]*>[\s\S]*?Enviar lead/.test(html)
		const rafael = { id: 'c1', nome: 'Rafael Lima', email: 'rafael@dw.com.br' }
		const voce = { id: 'g', nome: 'Gabriela Pires', email: 'gabriela@dw.com.br' }
		// 500 pós-commit: o lead já é dela, "Você" saiu das opções e o `escolhido` segue com o id dela
		const aPropria = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				envio={{ ...base, opcoes: corretoresDoEnvio([rafael], voce, '', 'g'), escolhido: 'g' }}
			/>,
		)
		expect(primario(aPropria)).toBe(true)
		// CORRETOR_INVALIDO: o corretor sumiu da lista relida
		const sumiu = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...base, opcoes: [rafael], escolhido: 'c2' }} />,
		)
		expect(primario(sumiu)).toBe(true)
		const valido = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...base, opcoes: [rafael], escolhido: 'c1' }} />,
		)
		expect(primario(valido)).toBe(false)
	})

	it('com "Você" nas opções: "Quem recebe" e "Escolha quem recebe o lead."; sem, "Corretor" e "Escolha um corretor."', () => {
		const dialogo = {
			titulo: 'Enviar lead',
			subtitulo: 'Ana · sem corretor',
			busca: '',
			escolhido: null,
			semOpcoes: 'x',
		}
		const rafael = { id: 'c1', nome: 'Rafael Lima', email: 'rafael@dw.com.br' }
		const voce = { id: 'g', nome: 'Gabriela Pires', email: 'gabriela@dw.com.br' }
		const comVoce = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				envio={{ ...dialogo, opcoes: corretoresDoEnvio([rafael], voce, '', null) }}
			/>,
		)
		expect(comVoce).toContain('<legend>Quem recebe</legend>')
		expect(comVoce).toContain('Escolha quem recebe o lead.')
		expect(comVoce).not.toContain('Escolha um corretor.')
		const semVoce = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...dialogo, opcoes: [rafael] }} />,
		)
		expect(semVoce).toContain('<legend>Corretor</legend>')
		expect(semVoce).toContain('Escolha um corretor.')
	})

	/** Task 118 (C-12): sem corretor ativo, a gerente vê só "Você"; o `semOpcoes` é de quando nem ela é opção. */
	it('sem corretor ativo: só "Você (Nome)", sem o semOpcoes; com o lead já dela, o semOpcoes aparece', () => {
		const voce = { id: 'g', nome: 'Gabriela Pires', email: 'gabriela@dw.com.br' }
		const dialogo = {
			titulo: 'Enviar lead',
			subtitulo: 'Ana · sem corretor',
			busca: '',
			escolhido: null,
			semOpcoes: 'Ninguém mais na equipe pode receber o lead.',
		}
		const semCorretores = corretoresDoEnvio([], voce, '', null)
		expect(semCorretores.map(c => c.nome)).toEqual(['Você (Gabriela Pires)'])
		const soVoce = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...dialogo, opcoes: semCorretores }} />,
		)
		expect(soVoce).toContain('Você (Gabriela Pires) · gabriela@dw.com.br')
		expect(soVoce).not.toContain('Ninguém mais na equipe pode receber o lead.')

		const jaDela = corretoresDoEnvio([], voce, '', 'g')
		expect(jaDela).toEqual([])
		const semNinguem = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...dialogo, opcoes: jaDela }} />,
		)
		expect(semNinguem).toContain('Ninguém mais na equipe pode receber o lead.')
		expect(semNinguem).not.toContain('Você (')
	})
})

/** Task 75: o "Vincular" do lead da captura ao cliente do CPF. */
describe('hub · A02 · vínculo do lead da captura ao cliente', () => {
	const primeiro = props.leads[0]!

	it('a ação aparece só na linha que a tem, ao lado do envio', () => {
		const comVinculo = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				leads={[
					{ ...primeiro, id: 'a', href: null, acaoDeEnvio: 'Enviar', acaoDeVinculo: true },
					{ ...primeiro, id: 'b', acaoDeEnvio: 'Enviar', acaoDeVinculo: false },
				]}
			/>,
		)
		expect(comVinculo).toContain('AÇÕES')
		expect(comVinculo.match(/>Vincular</g)).toHaveLength(1)
		expect(comVinculo.match(/>Enviar</g)).toHaveLength(2)
	})

	it('o diálogo oferece o cliente com o mesmo WhatsApp e, na outra escolha, o CPF', () => {
		const dialogo = {
			subtitulo: 'Maria da Captura · WhatsApp (83) 9 9876-5432',
			sugestao: { nome: 'Maria Cliente' },
			escolha: 'sugestao' as const,
			cpf: '',
		}
		const pelaSugestao = renderToStaticMarkup(<LeadsParaRecuperar {...props} vinculo={dialogo} />)
		expect(pelaSugestao).toContain('role="dialog"')
		expect(pelaSugestao).toContain('Maria Cliente, cliente com o mesmo WhatsApp')
		expect(pelaSugestao).not.toContain('placeholder="000.000.000-00"')

		const peloCpf = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				vinculo={{ ...dialogo, escolha: 'cpf', cpf: '529.982', erroDoCpf: 'CPF incompleto.' }}
			/>,
		)
		expect(peloCpf).toContain('value="529.982"')
		expect(peloCpf).toContain('CPF incompleto.')

		const semSugestao = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} vinculo={{ ...dialogo, sugestao: null, escolha: 'cpf' }} />,
		)
		expect(semSugestao).not.toContain('mesmo WhatsApp')
		expect(semSugestao).toContain('placeholder="000.000.000-00"')
	})
})

/** Alterações de 01/10 (tasks 79 e 80): a A02 mais compacta, a triagem junto do nome e as ações à vista. */
describe('hub · A02 · layout e ações', () => {
	const primeiro = props.leads[0]!
	const acoes = { aoTriar: () => {}, aoDelegar: () => {}, aoRetomar: () => {} }

	it('as linhas ficam mais juntas: respiro 10, e não o 13 do pen', () => {
		expect(html).toContain(`--tabela-respiro:${espaco(10)}`)
	})

	it('o nome tem largura fixa e a triagem fica logo ao lado, com a sobra', () => {
		// a largura do pen vai em `--coluna-largura` (task 91); sem largura, a coluna fica com a sobra
		expect(html).toMatch(/<th style="--coluna-largura:320px" data-largura="true">LEAD</)
		expect(html).toMatch(/<th>TRIAGEM</)
	})

	it('Triar e Delegar são botões, na mesma linha do selo: a triagem não aumenta a linha', () => {
		const linha = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				leads={[{ ...primeiro, triagem: null, delegadaA: null }]}
				triagem={acoes}
			/>,
		)
		expect(linha).toMatch(/data-forma="botao"[^>]*>Triar</)
		expect(linha).toMatch(/data-forma="botao"[^>]*>Delegar</)
		expect(linha).toContain('data-slot="triagem-do-lead" data-em-linha')
		expect(linha).not.toContain('data-empilhadas')
	})

	it('o Enviar é o botão cheio da linha; o Vincular, de contorno', () => {
		const linha = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				leads={[{ ...primeiro, acaoDeEnvio: 'Enviar ao corretor', acaoDeVinculo: true }]}
			/>,
		)
		expect(linha).toMatch(/data-forma="botao" data-destaque="true"[^>]*>.*Enviar ao corretor</)
		expect(linha).toMatch(/data-forma="botao"[^>]*>Vincular</)
		// na coluna AÇÕES, um embaixo do outro (task 80)
		expect(linha).toContain('class="dwhub-tabela-acoes" data-empilhadas')
	})
})

/** Task 118 (C-6): o lead que outra gerente enviou a ela; o aceite é na B02, no modo corretor. */
describe('A02 · o aviso dos envios para a gerente', () => {
	it('com o aviso, um botão "Atender como corretor" acima dos indicadores; sem ele, nada', () => {
		const comAviso = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				enviosParaVoce={{
					titulo: 'Um lead foi enviado a você',
					detalhe: 'Aceite até 14:03 no modo corretor.',
					aoAtender: () => {},
				}}
			/>,
		)
		expect(comAviso).toMatch(
			/<button type="button" class="dwhub-cartao-pre-aprovacoes" data-slot="envios-para-voce">.*Um lead foi enviado a você.*Atender como corretor.*<\/button>.*dwhub-indicadores/,
		)
		expect(html).not.toContain('envios-para-voce')
	})
})
