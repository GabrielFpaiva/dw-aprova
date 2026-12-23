import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/financiamentos/p1' })
const { Padrao } = await import('./Processo.stories')
const { Processo } = await import('./Processo')

type Props = ComponentProps<typeof Processo>

/** O painel "O que fazer agora" da lateral, até o painel seguinte. */
const painelDeAcoes = (html: string) =>
	html.slice(html.indexOf('O que fazer agora'), html.indexOf('Ver todos'))

describe('hub · C02 o que fazer agora', () => {
	/**
	 * Achado do percurso de 29/09: em "Enviado" a API manda só AVANCAR_ETAPA, que o painel não
	 * desenhava, e a frase de "nada a fazer" só saía com a lista vazia — o painel ficava em branco.
	 */
	it('em documentação enviada, o painel oferece avançar a etapa', () => {
		const html = renderToStaticMarkup(<Processo {...(Padrao.args as Props)} acoes={['AVANCAR_ETAPA']} />)
		expect(painelDeAcoes(html)).toContain('Avançar etapa')
	})

	it('sem ação nenhuma, o painel diz que não há nada a fazer', () => {
		const html = renderToStaticMarkup(<Processo {...(Padrao.args as Props)} acoes={[]} />)
		expect(painelDeAcoes(html)).toContain('Nada a fazer agora')
	})

	it('inconforme, o painel reenvia e não oferece o avançar genérico', () => {
		const html = renderToStaticMarkup(
			<Processo {...(Padrao.args as Props)} acoes={['REGISTRAR_INCONFORMIDADE', 'REENVIAR']} />,
		)
		expect(painelDeAcoes(html)).toContain('Corrigido: reenviar para análise')
		expect(painelDeAcoes(html)).not.toContain('Avançar etapa')
	})

	describe('aguardando assinatura (task 03)', () => {
		const comAcoes = (acoes: Props['acoes'], extra: Partial<Props> = {}) =>
			painelDeAcoes(
				renderToStaticMarkup(
					<Processo {...(Padrao.args as Props)} acoes={acoes} aoLiberarFormulario={() => {}} {...extra} />,
				),
			)

		it('depois do aceite, libera o formulário; sem o assinado, o envio não aparece', () => {
			const painel = comAcoes(['LIBERAR_FORMULARIO', 'REFAZER_SIMULACAO'])
			expect(painel).toContain('Liberar formulário')
			expect(painel).not.toContain('Registrar assinado recebido')
			expect(painel).not.toContain('Registrar envio externo')
		})

		it('com o formulário liberado, troca o arquivo ou registra o assinado', () => {
			const painel = comAcoes(['LIBERAR_FORMULARIO', 'REGISTRAR_ASSINADO_RECEBIDO', 'REFAZER_SIMULACAO'], {
				formularioLiberado: true,
			})
			expect(painel).toContain('Trocar formulário')
			expect(painel).toContain('Registrar assinado recebido')
		})

		/** Task 88: o PDF assinado que o corretor subiu, para o correspondente mandar ao banco. */
		it('com o PDF assinado do corretor, oferece baixá-lo junto do envio', () => {
			const painel = comAcoes(['REGISTRAR_ENVIO', 'REFAZER_SIMULACAO', 'BAIXAR_ASSINADO'], {
				aoBaixarAssinado: () => {},
			})
			expect(painel).toContain('Baixar formulário assinado')
			expect(painel).toContain('Registrar envio externo')
			expect(
				comAcoes(['REGISTRAR_ENVIO', 'REFAZER_SIMULACAO'], { aoBaixarAssinado: () => {} }),
			).not.toContain('Baixar formulário assinado')
		})

		it('sem quem trate o arquivo, o "Liberar formulário" não aparece', () => {
			const html = renderToStaticMarkup(
				<Processo
					{...(Padrao.args as Props)}
					acoes={['LIBERAR_FORMULARIO']}
					aoLiberarFormulario={undefined}
				/>,
			)
			expect(painelDeAcoes(html)).not.toContain('Liberar formulário')
		})
	})
})

/**
 * Task 87 (reunião de 08/10): depois do aceite o "Cadastrar nova simulação" não aparece mais. A volta à
 * simulação, se o banco mudar as condições, é o "Refazer simulação", escondido no painel da aba Simulações.
 */
describe('hub · C02 refazer simulação (task 87)', () => {
	const ACEITO: Props['acoes'] = ['LIBERAR_FORMULARIO', 'REFAZER_SIMULACAO']
	const tela = (extra: Partial<Props>) =>
		renderToStaticMarkup(
			<Processo
				{...(Padrao.args as Props)}
				acoes={ACEITO}
				aoLiberarFormulario={() => {}}
				aoRefazerSimulacao={() => {}}
				{...extra}
			/>,
		)

	it('depois do aceite, o "O que fazer agora" não oferece simulação nenhuma', () => {
		const painel = painelDeAcoes(tela({ abaAtiva: 'ETAPAS' }))
		expect(painel).not.toContain('Cadastrar nova simulação')
		expect(painel).not.toContain('Refazer simulação')
		expect(painel).toContain('Liberar formulário')
	})

	it('o "Refazer simulação" fica no painel da aba Simulações, e só nela', () => {
		expect(tela({ abaAtiva: 'SIMULACOES' })).toContain('Refazer simulação')
		expect(tela({ abaAtiva: 'ETAPAS' })).not.toContain('Refazer simulação')
		expect(tela({ abaAtiva: 'DOCUMENTOS' })).not.toContain('Refazer simulação')
	})

	it('sem a ação da API (ou sem quem a trate), não aparece', () => {
		expect(tela({ abaAtiva: 'SIMULACOES', acoes: ['LIBERAR_FORMULARIO'] })).not.toContain('Refazer simulação')
		expect(tela({ abaAtiva: 'SIMULACOES', aoRefazerSimulacao: undefined })).not.toContain('Refazer simulação')
	})

	it('só com o "Refazer", o painel diz que não há nada a fazer agora', () => {
		expect(painelDeAcoes(tela({ acoes: ['REFAZER_SIMULACAO'] }))).toContain('Nada a fazer agora')
	})

	it('a API de antes da task ainda oferece o "Cadastrar nova simulação", e ele continua funcionando', () => {
		const painel = painelDeAcoes(tela({ acoes: ['CADASTRAR_SIMULACAO', 'LIBERAR_FORMULARIO'] }))
		expect(painel).toContain('Cadastrar nova simulação')
	})
})

describe('hub · C02 sem botão bloqueado (task 55)', () => {
	it('em análise, sem ação no cabeçalho, nenhum botão sai desabilitado', () => {
		const html = renderToStaticMarkup(
			<Processo {...(Padrao.args as Props)} acoes={['REGISTRAR_CONFORMIDADE']} />,
		)
		expect(html).not.toMatch(/<button[^>]*disabled/)
		expect(html).not.toContain('Avançar etapa')
		expect(html).not.toContain('Pedir correção ao corretor')
	})

	it('um "Registrar conformidade" só, o do painel: a navbar não o repete', () => {
		const html = renderToStaticMarkup(
			<Processo {...(Padrao.args as Props)} acoes={['REGISTRAR_CONFORMIDADE']} />,
		)
		expect(html.match(/Registrar conformidade/g)).toHaveLength(1)
		expect(painelDeAcoes(html)).toContain('Registrar conformidade')
	})
})

/** Task 19: a aba Histórico voltou à C02, com a leitura dos eventos do processo. */
describe('hub · C02 aba Histórico', () => {
	it('a aba "Histórico" está entre as abas, sem contagem, e a tela abre nela quando a URL pede', () => {
		const html = renderToStaticMarkup(<Processo {...(Padrao.args as Props)} abaAtiva="HISTORICO" />)
		expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>\s*Histórico/)
		expect(html).toContain('Nada registrado ainda.')
	})

	it('o conteúdo da aba é o que a conectada passa', () => {
		const html = renderToStaticMarkup(
			<Processo {...(Padrao.args as Props)} abaAtiva="HISTORICO" historico={<p>Eventos do processo</p>} />,
		)
		expect(html).toContain('Eventos do processo')
		expect(html).not.toContain('Nada registrado ainda.')
	})

	it('nas outras abas o histórico não aparece', () => {
		const html = renderToStaticMarkup(
			<Processo {...(Padrao.args as Props)} historico={<p>Eventos do processo</p>} />,
		)
		expect(html).not.toContain('Eventos do processo')
	})
})

/** Task 96: a descrição e o print da análise de crédito, num painel da lateral, só quando há. */
describe('hub · C02 a análise de crédito com print e descrição', () => {
	const base = Padrao.args as Props

	it('mostra a descrição e o botão de baixar o print', () => {
		const html = renderToStaticMarkup(
			<Processo
				{...base}
				analiseDeCredito={{
					resumo: 'Aprovado · 30% do imóvel · 08/10 · Rodrigo Caldas',
					descricao: 'Consulta no sistema do banco',
					aoBaixarPrint: () => undefined,
				}}
			/>,
		)
		expect(html).toContain('Análise de crédito')
		expect(html).toContain('Consulta no sistema do banco')
		expect(html).toContain('Baixar print')
	})

	it('sem print, sem o botão', () => {
		const html = renderToStaticMarkup(
			<Processo {...base} analiseDeCredito={{ resumo: 'Recusado', descricao: 'Renda insuficiente' }} />,
		)
		expect(html).toContain('Renda insuficiente')
		expect(html).not.toContain('Baixar print')
	})

	it('sem a análise com anexos, nenhum painel novo', () => {
		expect(renderToStaticMarkup(<Processo {...base} />)).not.toContain('Baixar print')
	})
})

/** Task 92 (reunião de 08/10): o contato rápido com o cliente e com o corretor, no cabeçalho da C02. */
describe('hub · C02 WhatsApp do cliente e do corretor', () => {
	const base = Padrao.args as Props

	it('com os dois números, o cabeçalho tem os dois links, cada um dizendo de quem é', () => {
		const html = renderToStaticMarkup(
			<Processo
				{...base}
				processo={{
					...base.processo,
					cliente: 'Ana Paula Santos',
					corretor: 'Marina Souza',
					whatsappDoCliente: '83999124477',
					whatsappDoCorretor: '83988887777',
				}}
			/>,
		)

		expect(html).toContain('href="https://wa.me/5583999124477"')
		expect(html).toContain('aria-label="WhatsApp do cliente (Ana Paula Santos)"')
		expect(html).toContain('href="https://wa.me/5583988887777"')
		expect(html).toContain('aria-label="WhatsApp do corretor (Marina Souza)"')
		expect(html).toContain('WhatsApp do corretor')
	})

	it('sem os números (a API de antes), não há link nenhum', () => {
		expect(renderToStaticMarkup(<Processo {...base} />)).not.toContain('wa.me')
	})
})

/** Revisão da #441: o processo sem correspondente fica parado sem tela para a gerente dar um a ele. */
describe('hub · C02 da gerente no processo sem correspondente', () => {
	it('com a ação, o cabeçalho oferece "Atribuir correspondente"; sem ela, não', () => {
		const com = renderToStaticMarkup(
			<Processo {...(Padrao.args as Props)} daGerente aoAtribuirCorrespondente={() => {}} />,
		)
		expect(com).toContain('Atribuir correspondente')
		expect(renderToStaticMarkup(<Processo {...(Padrao.args as Props)} daGerente />)).not.toContain(
			'Atribuir correspondente',
		)
	})
})

/** Revisão da #441: o envio feito por fora sem protocolo se completa pela C02. */
describe('hub · C02 com o envio sem protocolo', () => {
	it('com a ação, o cabeçalho oferece "Registrar protocolo"; sem ela, não', () => {
		const com = renderToStaticMarkup(
			<Processo
				{...(Padrao.args as Props)}
				acoes={['REGISTRAR_PROTOCOLO']}
				aoRegistrarProtocolo={() => {}}
			/>,
		)
		expect(com).toContain('Registrar protocolo')
		expect(
			renderToStaticMarkup(
				<Processo {...(Padrao.args as Props)} acoes={[]} aoRegistrarProtocolo={() => {}} />,
			),
		).not.toContain('Registrar protocolo')
	})
})

/**
 * Segunda revisão da #441: com a correção aberta, o erro mandava a gerente marcá-la como feita, mas a C02 dela não tinha
 * o "Corrigido". Agora a API o oferece (`MARCAR_CORRIGIDO`) e diz por que não há destino (`bloqueio`).
 */
describe('hub · C02 da gerente com a correção aberta', () => {
	it('o "O que fazer agora" tem o "Corrigido" e diz por que a etapa não muda', () => {
		const html = renderToStaticMarkup(
			<Processo
				{...(Padrao.args as Props)}
				daGerente
				acoes={['MARCAR_CORRIGIDO', 'REGISTRAR_INCONFORMIDADE']}
				bloqueioDoForcar="Há correção aberta com o corretor: marque Corrigido."
			/>,
		)
		const painel = painelDeAcoes(html)
		expect(painel).toContain('>Corrigido<')
		expect(painel).toContain('Há correção aberta com o corretor')
		expect(html).not.toContain('Avançar para…')
		const sem = painelDeAcoes(
			renderToStaticMarkup(<Processo {...(Padrao.args as Props)} daGerente acoes={[]} />),
		)
		expect(sem).not.toContain('>Corrigido<')
		expect(sem).not.toContain('Há correção aberta')
	})
})
