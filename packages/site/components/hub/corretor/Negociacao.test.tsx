import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes/c1', useRouter: () => ({}) }))
const { Padrao } = await import('./Negociacao.stories')
const { NegociacaoDoCorretor } = await import('./Negociacao')

type Props = ComponentProps<typeof NegociacaoDoCorretor>
const comSimulacao = (extra: Partial<Props>): Props => {
	const base = Padrao.args as Props
	return {
		...base,
		financiamento: [{ rotulo: 'Parcela estimada', valor: 'R$ 735,61' }],
		acoes: { ...base.acoes, aceitarSimulacao: 'ligado' },
		pdfDaSimulacao: {},
		...extra,
	}
}

/** Teste de 28/09: a simulação só aparecia na lateral da aba Negociação. */
describe('hub · B08 aba Financiamento', () => {
	it('embutida no cliente, mostra só o financiamento: simulação, PDF e aceite, sem a jornada', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor {...comSimulacao({ embutido: true, soFinanciamento: true })} />,
		)
		expect(html).toContain('R$ 735,61')
		expect(html).toContain('Ver PDF')
		expect(html).toContain('Cliente aceitou a simulação')
		expect(html).not.toContain('Etapa comercial')
	})

	it('na própria B08, a aba Financiamento deixa de ser "em construção"', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor
				{...comSimulacao({ abaAtiva: 'FINANCIAMENTO', conteudoDaAba: <p>em construção</p> })}
			/>,
		)
		expect(html).toContain('Cliente aceitou a simulação')
		expect(html).not.toContain('em construção')
	})
})

/**
 * Task 90 (reunião de 08/10): na aba, o painel desenhado para a lateral de 400 ocupava a largura toda,
 * com rótulo e valor nas pontas e botões de 1.374 px. A coluna da aba leva a marca do layout largo
 * (dados à esquerda, ações num trilho de 400); a lateral da Jornada fica como o pen desenha.
 */
describe('hub · B08 aba Financiamento larga', () => {
	const MARCA = 'data-financiamento-largo'

	it('na própria B08, a coluna da aba leva o layout largo', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor {...comSimulacao({ abaAtiva: 'FINANCIAMENTO' })} />,
		)
		expect(html).toContain(MARCA)
	})

	it('embutida no cliente (B16), também', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor {...comSimulacao({ embutido: true, soFinanciamento: true })} />,
		)
		expect(html).toContain(MARCA)
	})

	it('na Jornada, a lateral de 400 continua sem ele', () => {
		const html = renderToStaticMarkup(<NegociacaoDoCorretor {...comSimulacao({ abaAtiva: 'JORNADA' })} />)
		expect(html).toContain('Cliente aceitou a simulação')
		expect(html).not.toContain(MARCA)
	})
})

/**
 * Task 88 (reunião de 08/10): o corretor registra o formulário assinado subindo o PDF. O botão vem da API
 * (`REGISTRAR_ASSINADO`) e abre o seletor de PDF do navegador; na visão do Gerente, nunca.
 */
describe('hub · B08 formulário assinado pelo corretor', () => {
	const comAssinado = (extra: Partial<Props> = {}) =>
		renderToStaticMarkup(
			<NegociacaoDoCorretor
				{...comSimulacao({
					acoes: { ...(Padrao.args as Props).acoes, registrarAssinado: true },
					aoEnviarAssinado: () => {},
					...extra,
				})}
			/>,
		)

	it('aparece quando a API oferece, com o seletor de PDF', () => {
		const html = comAssinado()
		expect(html).toContain('Enviar formulário assinado')
		expect(html).toMatch(/<input[^>]*type="file"[^>]*accept="application\/pdf,.pdf"/)
	})

	it('some quando a API não oferece, e na visão do Gerente', () => {
		expect(renderToStaticMarkup(<NegociacaoDoCorretor {...comSimulacao({})} />)).not.toContain(
			'Enviar formulário assinado',
		)
		expect(comAssinado({ somenteLeitura: true })).not.toContain('Enviar formulário assinado')
	})

	it('sem quem trate o arquivo, o botão não aparece', () => {
		expect(comAssinado({ aoEnviarAssinado: undefined })).not.toContain('Enviar formulário assinado')
	})
})

/** Task 45, opção A: o aceite espera a primeira leva completa, como a API. */
describe('hub · B08 aceite com documento faltando', () => {
	const faltando = (extra: Partial<Props> = {}) =>
		renderToStaticMarkup(
			<NegociacaoDoCorretor
				{...comSimulacao({
					acoes: { ...(Padrao.args as Props).acoes, aceitarSimulacao: 'desligado' },
					documentosQueFaltam: ['comprovante de residência', 'RG ou CNH'],
					aoAnexarDocumentos: () => {},
					...extra,
				})}
			/>,
		)
	const botaoDoAceite = (html: string) =>
		html.match(/<button[^>]*>(?:(?!<\/button>).)*Cliente aceitou a simulação<\/button>/)?.[0] ?? ''

	it('o botão aparece desligado, com a dica no title', () => {
		const botao = botaoDoAceite(faltando())
		expect(botao).toContain('disabled')
		expect(botao).toContain(
			'title="Falta anexar: comprovante de residência e RG ou CNH. O aceite espera a documentação completa."',
		)
	})
	it('a dica também fica à vista, com o "Anexar documentos" ao lado: no celular não há title', () => {
		const html = faltando()
		expect(html).toContain(
			'<p>Falta anexar: comprovante de residência e RG ou CNH. O aceite espera a documentação completa.</p>',
		)
		expect(html).toContain('Anexar documentos')
	})
	it('ligado, sem dica e sem o anexar', () => {
		const html = renderToStaticMarkup(<NegociacaoDoCorretor {...comSimulacao({})} />)
		expect(botaoDoAceite(html)).not.toContain('disabled')
		expect(html).not.toContain('O aceite espera a documentação completa')
	})
})

/** Task 66 (decisão 8 de 29/09): o corretor simula na carteira dele, pela C04. */
describe('hub · B08 "Cadastrar simulação"', () => {
	it('aparece no painel do financiamento quando a leitura admite, ao lado do aceite', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor
				{...comSimulacao({
					acoes: { ...(Padrao.args as Props).acoes, aceitarSimulacao: 'ligado', cadastrarSimulacao: true },
				})}
			/>,
		)
		expect(html).toContain('Cadastrar simulação')
		expect(html).toContain('Cliente aceitou a simulação')
	})
	it('some quando a leitura não admite', () => {
		const html = renderToStaticMarkup(<NegociacaoDoCorretor {...comSimulacao({})} />)
		expect(html).not.toContain('Cadastrar simulação')
	})
	it('na visão do Gerente, nunca', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor
				{...comSimulacao({
					somenteLeitura: true,
					acoes: { ...(Padrao.args as Props).acoes, cadastrarSimulacao: true },
				})}
			/>,
		)
		expect(html).not.toContain('Cadastrar simulação')
	})
})

/**
 * Review da #185: o crédito não aprovado encerra o processo, que segue no painel para o corretor ler o
 * resultado. A sinalização tem de aparecer junto dele — é por ela que um processo novo nasce.
 */
describe('hub · B08 depois do crédito não aprovado', () => {
	const naoAprovado = (extra: Partial<Props>): Props => {
		const base = Padrao.args as Props
		return {
			...base,
			financiamento: [{ rotulo: 'Análise de crédito', valor: 'Recusado · 28/09 · Rodrigo Caldas' }],
			acoes: { ...base.acoes, sinalizarDocumentacao: 'ligado', aceitarSimulacao: 'oculto' },
			abaAtiva: 'FINANCIAMENTO',
			...extra,
		}
	}
	it('o resultado e a sinalização de um processo novo, juntos', () => {
		const html = renderToStaticMarkup(<NegociacaoDoCorretor {...naoAprovado({})} />)
		expect(html).toContain('Recusado · 28/09 · Rodrigo Caldas')
		expect(html).toContain('Documentação anexada')
		expect(html).toContain('processo novo')
	})
	it('com documento faltando, leva a anexar antes', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor {...naoAprovado({ documentosQueFaltam: ['Contracheque'] })} />,
		)
		expect(html).toContain('Recusado · 28/09 · Rodrigo Caldas')
		expect(html).toContain('Anexar documentos')
		expect(html).not.toContain('Documentação anexada')
	})
	it('sem a sinalização ligada (processo vivo), só o painel', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor
				{...naoAprovado({ acoes: { ...(Padrao.args as Props).acoes, sinalizarDocumentacao: 'oculto' } })}
			/>,
		)
		expect(html).not.toContain('Documentação anexada')
	})
})

/** Hub sem admin, decisão 11: as abas Negociação e Financiamento do cliente na visão do Gerente (D05). */
describe('hub · B08 embutida na visão do Gerente', () => {
	const SEM_ACOES: Props['acoes'] = {
		trocar: 'oculto',
		cancelar: 'oculto',
		avisarDesistencia: false,
		sinalizarDocumentacao: 'oculto',
		aceitarSimulacao: 'oculto',
		registrarContrato: false,
	}
	const doGerente = (extra: Partial<Props>) =>
		renderToStaticMarkup(
			<NegociacaoDoCorretor
				{...comSimulacao({
					embutido: true,
					somenteLeitura: true,
					telefone: '83999994821',
					acoes: SEM_ACOES,
					inconformidade: { subtitulo: 'Pedida há 2 dias', texto: 'certidão vencida' },
					pendencia: { subtitulo: 'Criada há 1 dia', texto: 'Comprovante ilegível.' },
					...extra,
				})}
			/>,
		)

	it('na aba Negociação, mostra a jornada e o financiamento, sem botão que escreve', () => {
		const html = doGerente({})
		expect(html).toContain('Etapa comercial')
		expect(html).toContain('R$ 735,61')
		expect(html).toContain('certidão vencida')
		expect(html).toContain('Comprovante ilegível.')
		for (const texto of ['Trocar unidade', 'Cancelar negociação', 'Corrigido', 'Anexar', 'Cliente aceitou'])
			expect({ texto, aparece: html.includes(texto) }).toEqual({ texto, aparece: false })
		expect(html).not.toContain('wa.me')
		expect(html).not.toContain('Você atualiza')
	})

	it('na aba Financiamento, o PDF da simulação continua: ver é leitura', () => {
		const html = doGerente({ soFinanciamento: true })
		expect(html).toContain('Ver PDF')
		expect(html).not.toContain('Etapa comercial')
	})

	it('sem processo, não oferece anexar nem sinalizar: diz o que falta', () => {
		const html = doGerente({
			financiamento: null,
			inconformidade: null,
			pendencia: null,
			semProcesso: 'O correspondente ainda não abriu o processo de financiamento.',
			documentosQueFaltam: ['RG e CPF'],
		})
		expect(html).toContain('O correspondente ainda não abriu o processo')
		expect(html).not.toContain('Anexar')
		expect(html).not.toContain('Documentação anexada')
	})
})

/** Task 13: Documentos e Visitas levam o número, como no pen (P8i5D: "Documentos  7", "Visitas  2"). */
describe('hub · B08 contagem das abas', () => {
	it('o número vai ao lado de Documentos e Visitas', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor {...(Padrao.args as Props)} contagem={{ DOCUMENTOS: 7, VISITAS: 2 }} />,
		)
		const texto = html.replace(/<[^>]+>/g, '|')
		expect(texto).toContain('Documentos  7')
		expect(texto).toContain('Visitas  2')
	})

	it('sem a contagem (leitura a caminho), as abas ficam só com o nome', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor {...(Padrao.args as Props)} contagem={undefined} />,
		)
		expect(html.replace(/<[^>]+>/g, '|')).not.toMatch(/Documentos {2}\d/)
	})
})

/** Task 69: o painel "Financeiro" depois da conformidade; o corretor lê, o Gerente (D05) registra. */
describe('hub · B08 painel do financeiro', () => {
	const financeiro = {
		lido: {
			id: 'f1',
			negociacaoId: 'n1',
			etapa: 'AGUARDANDO_PREFEITURA',
			prefeituraPagouEm: null,
			nota: null,
			pagamento: null,
			abertoEm: new Date('2026-09-18T15:00:00Z'),
			atualizadoEm: new Date('2026-09-18T15:00:00Z'),
			encerradoEm: null,
		},
		acao: { rotulo: 'Registrar pagamento da prefeitura', aoClicar: () => {} },
	}

	it('sem financeiro (antes da conformidade, ou a API de antes), não há painel', () => {
		expect(renderToStaticMarkup(<NegociacaoDoCorretor {...comSimulacao({})} />)).not.toContain(
			'aria-label="Financeiro"',
		)
	})

	it('o corretor lê a etapa, e não registra mesmo que a ação venha', () => {
		const html = renderToStaticMarkup(<NegociacaoDoCorretor {...comSimulacao({ financeiro })} />)
		expect(html).toContain('aria-label="Financeiro"')
		expect(html).toContain('Aguardando a prefeitura')
		expect(html).not.toContain('Registrar pagamento da prefeitura')
	})

	it('o Gerente, na D05 em leitura, registra a próxima etapa', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor {...comSimulacao({ financeiro, somenteLeitura: true })} />,
		)
		expect(html).toContain('Registrar pagamento da prefeitura')
	})
})

/** Task 96: o print da análise de crédito sai no mesmo bloco do PDF da simulação, sem linha nova. */
describe('hub · B08 print da análise de crédito', () => {
	const blocos = (html: string) => (html.match(/class="dwhub-pendencia" data-continua/g) ?? []).length

	it('com print, o botão de baixar entra no bloco dos arquivos', () => {
		const sem = renderToStaticMarkup(
			<NegociacaoDoCorretor {...comSimulacao({ soFinanciamento: true, embutido: true })} />,
		)
		const com = renderToStaticMarkup(
			<NegociacaoDoCorretor
				{...comSimulacao({
					soFinanciamento: true,
					embutido: true,
					printDaAnalise: { aoBaixar: () => undefined },
				})}
			/>,
		)
		expect(com).toContain('Baixar print da análise')
		expect(blocos(com)).toBe(blocos(sem))
	})

	it('só o print, sem PDF da simulação, também aparece', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor
				{...comSimulacao({
					soFinanciamento: true,
					embutido: true,
					pdfDaSimulacao: undefined,
					printDaAnalise: { aoBaixar: () => undefined },
				})}
			/>,
		)
		expect(html).toContain('Baixar print da análise')
		expect(html).not.toContain('Ver PDF')
	})
})

/** Task 92 (reunião de 08/10): o corretor e o correspondente se falam pelo WhatsApp, à vista no painel. */
describe('hub · B08 WhatsApp do correspondente', () => {
	it('o painel do financiamento tem o WhatsApp do correspondente, dizendo de quem é', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor
				{...comSimulacao({ whatsappDoCorrespondente: { telefone: '83977776666', nome: 'Rodrigo Caldas' } })}
			/>,
		)

		expect(html).toContain('href="https://wa.me/5583977776666"')
		expect(html).toContain('aria-label="WhatsApp do correspondente (Rodrigo Caldas)"')
		expect(html).toContain('WhatsApp do correspondente')
	})

	it('sem o número (ou a API de antes), não há link', () => {
		expect(renderToStaticMarkup(<NegociacaoDoCorretor {...comSimulacao({})} />)).not.toContain(
			'WhatsApp do correspondente',
		)
	})
})
