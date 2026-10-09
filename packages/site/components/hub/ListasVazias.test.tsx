import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { VisaoGeral as VisaoGeralCorrespondente } from './correspondente/VisaoGeral'
import * as VisaoGeralCorrespondenteStories from './correspondente/VisaoGeral.stories'
import { Interesses } from './corretor/Interesses'
import * as InteressesStories from './corretor/Interesses.stories'
import { VisaoGeralCorretor } from './corretor/VisaoGeral'
import * as VisaoGeralCorretorStories from './corretor/VisaoGeral.stories'
import { Auditoria } from './gerente/Auditoria'
import * as AuditoriaStories from './gerente/Auditoria.stories'
import { Imoveis } from './gerente/Imoveis'
import * as ImoveisStories from './gerente/Imoveis.stories'

/**
 * As listas fora de tabela que, vazias, ficavam só com o título do painel (anexo B, P2 do N3). A
 * base de cada caso é a story com dado fixo, com a lista esvaziada.
 */
describe('hub · listas vazias dizem que não há nada', () => {
	it('B01 · a fila do corretor', () => {
		const args = VisaoGeralCorretorStories.Padrao.args as Parameters<typeof VisaoGeralCorretor>[0]
		const html = renderToStaticMarkup(<VisaoGeralCorretor {...args} fila={[]} />)
		expect(html).toContain('Ninguém na sua fila agora.')
	})

	it('B11 · os interesses recebidos e os encerrados', () => {
		const args = InteressesStories.Padrao.args as Parameters<typeof Interesses>[0]
		expect(renderToStaticMarkup(<Interesses {...args} interesses={[]} />)).toContain(
			'Nenhum interesse recebido agora.',
		)
		expect(renderToStaticMarkup(<Interesses {...args} interesses={[]} encerrados />)).toContain(
			'Nenhum interesse encerrado.',
		)
	})

	it('A09 · os empreendimentos', () => {
		const args = ImoveisStories.Padrao.args as Parameters<typeof Imoveis>[0]
		expect(renderToStaticMarkup(<Imoveis {...args} empreendimentos={[]} />)).toContain(
			'Nenhum empreendimento cadastrado ainda.',
		)
	})

	it('A12 · a auditoria', () => {
		const args = AuditoriaStories.Padrao.args as Parameters<typeof Auditoria>[0]
		expect(renderToStaticMarkup(<Auditoria {...args} eventos={[]} />)).toContain('Nenhum evento no período.')
	})

	it('C02 · a fila vazia do correspondente não oferece "Ver todos os 0"', () => {
		const args = VisaoGeralCorrespondenteStories.FilaVazia.args as Parameters<
			typeof VisaoGeralCorrespondente
		>[0]
		const html = renderToStaticMarkup(<VisaoGeralCorrespondente {...args} />)
		expect(html).not.toContain('Ver todos os 0')
		expect(html).toContain('Nenhum processo esperando por você agora.')
	})

	it('com item, nenhuma frase de vazio aparece', () => {
		const args = VisaoGeralCorretorStories.Padrao.args as Parameters<typeof VisaoGeralCorretor>[0]
		expect(renderToStaticMarkup(<VisaoGeralCorretor {...args} />)).not.toContain('Ninguém na sua fila')
	})
})
