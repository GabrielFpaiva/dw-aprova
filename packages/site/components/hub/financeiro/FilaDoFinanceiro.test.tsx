import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDoFinanceiro } from '../DialogoDoFinanceiro'
import { PainelDoFinanceiro } from '../PainelDoFinanceiro'
import { FilaDoFinanceiro } from './FilaDoFinanceiro'
import { Padrao } from './FilaDoFinanceiro.stories'

type Props = Parameters<typeof FilaDoFinanceiro>[0]
const args = Padrao.args as Props

/** O `<input>` de um campo, pelo placeholder. */
const campo = (html: string, placeholder: string) =>
	html.match(new RegExp(`<input[^>]*placeholder="${placeholder}"[^>]*>`))?.[0] ?? ''

describe('hub · fila do financeiro (task 69)', () => {
	it('abas por etapa com a contagem, e a próxima etapa em cada linha', () => {
		const html = renderToStaticMarkup(<FilaDoFinanceiro {...args} />)
		for (const aba of [
			'Em aberto',
			'Aguardando a prefeitura',
			'Prefeitura pagou',
			'Nota emitida',
			'Encerrado',
		])
			expect(html).toContain(aba)
		expect(html).toContain('4 vendas em aberto')
		expect(html).toContain('Registrar pagamento da prefeitura')
		expect(html).toContain('Encerrar financeiro')
	})

	it('a linha sem ação (encerrada, ou com a lista relendo) não oferece nada', () => {
		const html = renderToStaticMarkup(
			<FilaDoFinanceiro {...args} vendas={args.vendas.map(v => ({ ...v, acao: undefined }))} />,
		)
		expect(html).not.toContain('Registrar pagamento da prefeitura')
	})

	it('vazia, diz que ninguém espera; cortada, diz quantas ficaram de fora', () => {
		expect(renderToStaticMarkup(<FilaDoFinanceiro {...args} vendas={[]} />)).toContain(
			'Nenhuma venda esperando o financeiro.',
		)
		expect(renderToStaticMarkup(<FilaDoFinanceiro {...args} deFora={3} />)).toContain(
			'3 ficaram de fora desta aba',
		)
	})

	it('o painel lê cada etapa, e só mostra a ação que recebe', () => {
		const lido = {
			id: 'f1',
			negociacaoId: 'n1',
			etapa: 'PREFEITURA_PAGOU',
			prefeituraPagouEm: '2026-09-20',
			nota: null,
			pagamento: null,
			abertoEm: new Date('2026-09-18T15:00:00Z'),
			atualizadoEm: new Date('2026-09-20T15:00:00Z'),
			encerradoEm: null,
		}
		const leitura = renderToStaticMarkup(<PainelDoFinanceiro financeiro={lido} />)
		expect(leitura).toContain('Prefeitura pagou em')
		expect(leitura).toContain('20/09/2026')
		expect(leitura).not.toContain('<button')

		const doGerente = renderToStaticMarkup(
			<PainelDoFinanceiro
				financeiro={lido}
				acao={{ rotulo: 'Registrar nota emitida', aoClicar: () => {} }}
			/>,
		)
		expect(doGerente).toContain('Registrar nota emitida')
	})

	it('cada passo pede só o que a API registra nele', () => {
		const vazio = { data: '29/09/2026', numero: '', valor: '', forma: '' as const }
		const prefeitura = renderToStaticMarkup(
			<DialogoDoFinanceiro passo="prefeitura" subtitulo="Ana" digitado={vazio} />,
		)
		expect(prefeitura).toContain('Data do pagamento da prefeitura')
		expect(prefeitura).not.toContain('Valor')

		const nota = renderToStaticMarkup(<DialogoDoFinanceiro passo="nota" subtitulo="Ana" digitado={vazio} />)
		expect(nota).toContain('Número da nota')
		expect(nota).toContain('Valor da nota')
		expect(nota).not.toContain('Forma de pagamento')

		const pagamento = renderToStaticMarkup(
			<DialogoDoFinanceiro passo="pagamento" subtitulo="Ana" digitado={vazio} />,
		)
		expect(pagamento).toContain('Forma de pagamento')
		for (const forma of ['Pix', 'Transferência', 'Boleto', 'Cheque'])
			expect(pagamento).toContain(`>${forma}<`)

		const encerrar = renderToStaticMarkup(
			<DialogoDoFinanceiro passo="encerramento" subtitulo="Ana" digitado={vazio} />,
		)
		expect(encerrar).toContain('Encerrar financeiro')
		expect(encerrar).not.toContain('<input')
	})

	/** Revisar-pr, #129: o limite nativo corta antes do trim e da máscara; quem conta é a validação. */
	it('os campos não têm limite bruto, e ficam só de leitura enquanto salva', () => {
		const digitado = { data: '29/09/2026', numero: 'NFS-e 457', valor: 'R$ 4.500', forma: '' as const }
		const salvando = renderToStaticMarkup(
			<DialogoDoFinanceiro passo="nota" subtitulo="Ana" digitado={digitado} salvando />,
		)
		for (const placeholder of ['Como está impresso na nota', 'dd/mm/aaaa', 'R\\$ 0,00']) {
			expect(campo(salvando, placeholder).toLowerCase()).not.toContain('maxlength')
			expect(campo(salvando, placeholder)).toContain('readOnly')
		}
	})
})
