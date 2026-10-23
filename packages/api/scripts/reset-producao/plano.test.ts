import { describe, expect, it } from 'bun:test'
import { contasAManter, planejarReset, type TabelaLida } from './plano'

const tabelas: TabelaLida[] = [
	{ nome: 'cliente', linhas: 15 },
	{ nome: 'evento_auditoria', linhas: 290 },
	{ nome: 'empreendimento', linhas: 5 },
	{ nome: 'unidade', linhas: 15 },
	{ nome: 'regra_operacional', linhas: 0 },
	{ nome: 'usuario', linhas: 8 },
	{ nome: 'convite', linhas: 5 },
]

describe('o plano do reset de produção', () => {
	it('mantém a equipe, as regras do Gerente e, por padrão, os imóveis; trunca o resto', () => {
		const plano = planejarReset(tabelas, { manterImoveis: true })
		expect(plano.mantidas).toEqual(['empreendimento', 'regra_operacional', 'unidade', 'usuario'])
		expect(plano.truncadas).toEqual(['cliente', 'convite', 'evento_auditoria'])
		expect(plano.linhasApagadas).toBe(15 + 5 + 290)
	})

	it('sem manter os imóveis, o estoque vai junto', () => {
		const plano = planejarReset(tabelas, { manterImoveis: false })
		expect(plano.mantidas).toEqual(['regra_operacional', 'usuario'])
		expect(plano.truncadas).toContain('empreendimento')
		expect(plano.truncadas).toContain('unidade')
	})

	it('uma tabela nova que ninguém listou é truncada, não mantida por acaso', () => {
		const plano = planejarReset([...tabelas, { nome: 'tabela_nova', linhas: 3 }], { manterImoveis: true })
		expect(plano.truncadas).toContain('tabela_nova')
	})

	it('o drizzle e o cron não entram: só o schema public é lido', () => {
		// a lista vem de `pg_tables where schemaname = 'public'`; aqui só garantimos que o plano não inventa nomes
		const plano = planejarReset(tabelas, { manterImoveis: true })
		for (const nome of [...plano.mantidas, ...plano.truncadas])
			expect(tabelas.map(t => t.nome)).toContain(nome)
	})
})

describe('as contas que ficam', () => {
	const equipe = [
		{ id: 'g1', email: 'gerente@dw.com', papel: 'GERENTE', ativo: true },
		{ id: 'g2', email: 'dono@dw.com', papel: 'DONO', ativo: true },
		{ id: 'c1', email: 'corretor@dw.com', papel: 'CORRETOR', ativo: true },
		{ id: 'x1', email: 'antigo@dw.com', papel: 'GERENTE', ativo: false },
	]

	it('sem lista, ficam os gerentes ativos (inclusive o nome antigo DONO), que são quem convida', () => {
		expect(contasAManter(equipe, []).map(c => c.id)).toEqual(['g1', 'g2'])
	})

	it('com a lista de e-mails, ficam exatamente esses, sem diferenciar maiúsculas', () => {
		expect(contasAManter(equipe, ['Corretor@DW.com', 'gerente@dw.com']).map(c => c.id)).toEqual(['g1', 'c1'])
	})

	it('e-mail da lista que não existe no banco é erro: ninguém quer descobrir depois que ficou sem conta', () => {
		expect(() => contasAManter(equipe, ['ninguem@dw.com'])).toThrow(/ninguem@dw\.com/)
	})
})
