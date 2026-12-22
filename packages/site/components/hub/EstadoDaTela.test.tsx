import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Glob } from 'bun'
import { Plus, UserPlus } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ErroDaApi } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { PerfilDoHubContext } from '@/lib/hub/perfil'
import { EstadoDaTela, EstadoNaAba, EstadoSemPerfil } from './EstadoDaTela'

describe('hub · EstadoDaTela', () => {
	/** G03: "nunca troca a tela inteira: só o corpo vira esqueleto". */
	it('carregando, a navbar fica e só o corpo vira esqueleto', () => {
		const html = renderToStaticMarkup(<EstadoDaTela navbar={{ iniciais: 'GP' }} />)
		expect(html).toContain('data-slot="navbar"')
		expect(html).toContain('data-slot="esqueleto"')
		expect(html).toContain('role="status"')
		expect(html).toContain('Carregando')
		expect(html).not.toContain('role="alert"')
	})

	it('carregando, o botão flutuante sai desligado e com o ícone do celular da tela', () => {
		const html = renderToStaticMarkup(
			<EstadoDaTela
				navbar={{ iniciais: 'GP', acao: { rotulo: 'Novo lead', icone: UserPlus, iconeNoCelular: Plus } }}
			/>,
		)
		const botao = html.slice(html.indexOf('</nav>'))
		expect(botao).toContain('aria-label="Novo lead"')
		expect(botao).toContain('disabled=""')
		expect(botao).toMatch(/lucide-plus dwhub-botao-flutuante-no-celular/)
	})
	/** Task 130.1: as abas da tela de leads ficam no carregando e no erro. */
	it('com `cabecalho`, ele fica à vista nos dois, e só o miolo vira esqueleto', () => {
		const cabecalho = <header>Leads</header>
		const lendo = renderToStaticMarkup(
			<EstadoDaTela navbar={{ iniciais: 'GP' }} cabecalho={cabecalho} forma={ESQUELETO_DA_TELA.ESTEIRA} />,
		)
		expect(lendo).toContain('<header>Leads</header>')
		expect(lendo).toContain('data-slot="esqueleto"')
		expect(lendo).not.toContain('dwhub-cabecalho')
		const falhou = renderToStaticMarkup(
			<EstadoDaTela navbar={{ iniciais: 'GP' }} cabecalho={cabecalho} erro={new Error('x')} />,
		)
		expect(falhou).toContain('<header>Leads</header>')
		expect(falhou).toContain('Tentar de novo')
	})

	it('com erro, avisa e não desenha esqueleto', () => {
		const html = renderToStaticMarkup(<EstadoDaTela navbar={{ iniciais: 'GP' }} erro={new Error('x')} />)
		expect(html).toContain('role="alert"')
		expect(html).toContain('Não foi possível carregar esta tela')
		expect(html).not.toContain('data-slot="esqueleto"')
	})
})

/** Anexo B, item 44: só a falha passageira oferece "Tentar de novo". */
describe('hub · EstadoDaTela pelo motivo da falha', () => {
	it('403 diz que falta permissão, sem "Tentar de novo"', () => {
		const html = renderToStaticMarkup(
			<EstadoDaTela navbar={{ iniciais: 'GP' }} erro={new ErroDaApi(403, 'NAO_AUTORIZADO')} />,
		)
		expect(html).toContain('Você não tem permissão para ver esta tela.')
		expect(html).not.toContain('Tentar de novo')
	})

	it('404 diz que não encontrou, sem "Tentar de novo"', () => {
		const html = renderToStaticMarkup(
			<EstadoDaTela navbar={{ iniciais: 'GP' }} erro={new ErroDaApi(404, 'NEGOCIACAO_NAO_ENCONTRADA')} />,
		)
		expect(html).toContain('Não encontramos')
		expect(html).not.toContain('Tentar de novo')
	})

	it('5xx mantém o "Tentar de novo"', () => {
		const html = renderToStaticMarkup(
			<EstadoDaTela navbar={{ iniciais: 'GP' }} erro={new ErroDaApi(500, 'ERRO_INESPERADO')} />,
		)
		expect(html).toContain('Tentar de novo')
	})

	it('na aba, 403 também não oferece "Tentar de novo"', () => {
		const html = renderToStaticMarkup(<EstadoNaAba erro={new ErroDaApi(403, 'NAO_AUTORIZADO')} />)
		expect(html).toContain('permissão')
		expect(html).not.toContain('Tentar de novo')
	})

	it('sem perfil, oferece "Sair" ao lado do "Tentar de novo"', () => {
		const html = renderToStaticMarkup(<EstadoSemPerfil erro />)
		expect(html).toContain('Tentar de novo')
		expect(html).toContain('Sair')
	})
})

/**
 * Supertask de 29/09, A7: o carregamento tem a forma da tela que vai chegar, e não o esqueleto
 * genérico (título, 4 cartões, uma lista) de toda tela.
 */
describe('hub · EstadoDaTela com a forma da tela', () => {
	const contar = (html: string, trecho: string) => html.split(trecho).length - 1

	it('o detalhe desenha o cabeçalho de entidade, as abas e as duas colunas', () => {
		const html = renderToStaticMarkup(
			<EstadoDaTela navbar={{ iniciais: 'GP' }} forma={ESQUELETO_DA_TELA.B08} />,
		)
		expect(html).toContain('data-forma="detalhe"')
		expect(html).toContain('dwhub-esqueleto-entidade')
		expect(html).toContain('dwhub-esqueleto-abas')
		expect(html).toContain('data-lateral')
		expect(html).not.toContain('data-forma="generica"')
	})

	it('a visão geral tem 3 indicadores, como a tela (anexo B, item 58)', () => {
		const html = renderToStaticMarkup(
			<EstadoDaTela navbar={{ iniciais: 'GP' }} forma={ESQUELETO_DA_TELA.B01} />,
		)
		expect(contar(html, 'dwhub-esqueleto-indicador"')).toBe(3)
	})

	it('a lista é cabeçalho, abas e a tabela com as linhas', () => {
		const html = renderToStaticMarkup(<EstadoDaTela navbar={{ iniciais: 'GP' }} forma="lista" />)
		expect(html).toContain('data-forma="lista"')
		expect(contar(html, 'dwhub-esqueleto-tabela-linha"')).toBe(8)
		expect(html).not.toContain('data-lateral')
	})

	it('o formulário desenha pares de campos e a coluna da direita', () => {
		const html = renderToStaticMarkup(
			<EstadoDaTela navbar={{ iniciais: 'GP' }} forma={ESQUELETO_DA_TELA.C04} />,
		)
		expect(html).toContain('data-forma="formulario"')
		expect(contar(html, 'dwhub-esqueleto-campos"')).toBe(3)
		expect(html).toContain('--coluna-lateral:420px')
	})

	it('a C03 desenha a folha do visualizador', () => {
		const html = renderToStaticMarkup(
			<EstadoDaTela navbar={{ iniciais: 'GP' }} forma={ESQUELETO_DA_TELA.C03} />,
		)
		expect(html).toContain('dwhub-esqueleto-folha')
	})

	it('sem perfil, o esqueleto guarda o lugar da navbar, para o corpo não pular quando ela chega', () => {
		const html = renderToStaticMarkup(<EstadoSemPerfil />)
		expect(html).toContain('dwhub-esqueleto-navbar')
	})
})

/** "Nenhum `Esqueleto` genérico sobra fora do `EstadoSemPerfil`" (spec da supertask, A7). */
describe('hub · toda tela conectada passa a sua forma', () => {
	it('cada <EstadoDaTela> das telas conectadas tem `forma`', () => {
		const semForma: string[] = []
		for (const arquivo of new Glob('*/conectadas/*.tsx').scanSync(import.meta.dir)) {
			const fonte = readFileSync(join(import.meta.dir, arquivo), 'utf8')
			for (const [uso] of fonte.matchAll(/<EstadoDaTela\b[\s\S]*?\/>/g)) {
				if (!/\bforma=/.test(uso)) semForma.push(arquivo)
			}
		}
		expect(semForma).toEqual([])
	})
})

/**
 * Review da task 118 (P2-1): no modo corretor, o link de gerente (e-mail, sino) para o cliente ou a negociação de outro
 * corretor dá 404 na tela do corretor. Sem saída, ela ficava no "Não encontramos"; agora volta ao modo gerente ali mesmo.
 */
describe('hub · EstadoDaTela no modo corretor', () => {
	function noModo(erro: Error, noModoCorretor = true) {
		return renderToStaticMarkup(
			<PerfilDoHubContext.Provider
				value={{
					perfil: { id: 'g1', nome: 'Ana', papel: 'CORRETOR', noModoCorretor },
					carregando: false,
					erro: false,
					iniciais: 'AN',
					recarregar: () => {},
				}}
			>
				<EstadoDaTela navbar={{ iniciais: 'AN' }} erro={erro} />
			</PerfilDoHubContext.Provider>,
		)
	}

	it('404 e 403 no modo oferecem "Voltar ao modo gerente"', () => {
		const html = noModo(new ErroDaApi(404, 'CLIENTE_NAO_ENCONTRADO'))
		expect(html).toContain('Voltar ao modo gerente')
		// o cliente existe, fora da carteira dela: "pode ter sido removido" seria falso
		expect(html).toContain('No modo corretor, você vê só a sua carteira.')
		expect(html).not.toContain('Pode ter sido removido')
		expect(noModo(new ErroDaApi(403, 'NAO_AUTORIZADO'))).toContain('Voltar ao modo gerente')
	})

	it('fora do modo, ou na falha passageira, não', () => {
		expect(noModo(new ErroDaApi(404, 'CLIENTE_NAO_ENCONTRADO'), false)).not.toContain(
			'Voltar ao modo gerente',
		)
		expect(noModo(new ErroDaApi(500, 'ERRO_INESPERADO'))).not.toContain('Voltar ao modo gerente')
	})
})
