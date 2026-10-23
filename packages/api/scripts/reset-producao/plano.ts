/**
 * O plano do reset de produção (`reset-producao.ts`), sem banco: o que fica, o que vai, e quem continua com conta.
 * Puro, para o teste cobrir as decisões antes de elas encostarem em produção.
 */

export interface TabelaLida {
	nome: string
	linhas: number
}

export interface OpcoesDoPlano {
	/** Os empreendimentos e as unidades são da DW ou de teste: decisão de quem roda. */
	manterImoveis: boolean
}

export interface PlanoDoReset {
	mantidas: string[]
	truncadas: string[]
	linhasApagadas: number
}

/**
 * O que fica sempre: a equipe (`usuario`, que a limpeza de contas trata à parte, por e-mail) e as regras
 * operacionais do Gerente (G05). Os imóveis ficam por opção. **Tudo o mais no schema `public` é truncado**,
 * inclusive tabela nova que esta lista não conhece: o padrão é apagar, e manter é decisão explícita.
 */
const SEMPRE_MANTIDAS = ['usuario', 'regra_operacional'] as const
const IMOVEIS = ['empreendimento', 'unidade'] as const

export function planejarReset(tabelas: readonly TabelaLida[], opcoes: OpcoesDoPlano): PlanoDoReset {
	const manter = new Set<string>([...SEMPRE_MANTIDAS, ...(opcoes.manterImoveis ? IMOVEIS : [])])
	const nomes = [...tabelas].map(t => t.nome).sort()
	const mantidas = nomes.filter(nome => manter.has(nome))
	const truncadas = nomes.filter(nome => !manter.has(nome))
	const linhasApagadas = tabelas.filter(t => !manter.has(t.nome)).reduce((soma, t) => soma + t.linhas, 0)
	return { mantidas, truncadas, linhasApagadas }
}

export interface ContaLida {
	id: string
	email: string
	papel: string
	ativo: boolean
}

/** Como o Gerente pode estar gravado (`GERENTE_NO_BANCO` em `shared/auth/Papel.ts`). */
const GERENTE_NO_BANCO = ['GERENTE', 'DONO']

/**
 * Quem continua com conta depois do reset. Sem lista, os gerentes ativos: são eles que mandam os convites para o
 * resto da equipe criar as contas de novo. Com a lista (`MANTER_EMAILS`), exatamente ela, e um e-mail que o banco
 * não tem é erro, não aviso.
 */
export function contasAManter(equipe: readonly ContaLida[], emails: readonly string[]): ContaLida[] {
	if (emails.length === 0) return equipe.filter(c => c.ativo && GERENTE_NO_BANCO.includes(c.papel))
	const pedidos = emails.map(e => e.trim().toLowerCase()).filter(e => e !== '')
	const porEmail = new Map(equipe.map(c => [c.email.toLowerCase(), c]))
	const faltam = pedidos.filter(e => !porEmail.has(e))
	if (faltam.length > 0)
		throw new Error(`MANTER_EMAILS tem e-mail que não existe em usuario: ${faltam.join(', ')}`)
	return equipe.filter(c => pedidos.includes(c.email.toLowerCase()))
}

/** O e-mail como vai para o log: a primeira letra e o domínio (`g***@dw.com`). */
export function mascarar(email: string): string {
	const [usuario = '', dominio = ''] = email.split('@')
	return `${usuario.charAt(0)}***@${dominio}`
}
