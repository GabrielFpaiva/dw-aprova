/**
 * A forma do carregamento de cada tela do Hub (supertask de 29/09, A7). Antes, toda tela que lê a
 * API mostrava o mesmo esqueleto genérico (título, 4 cartões, uma lista), fosse uma lista, um
 * detalhe com abas ou um formulário: quando o dado chegava, a tela inteira pulava. Agora o esqueleto
 * tem a forma da tela que vai chegar. As medidas são as do "Anexo A7" do anexo B da auditoria.
 */
export type FormaDaTela = 'lista' | 'detalhe' | 'formulario' | 'visao-geral' | 'painel'

export interface DesenhoDoEsqueleto {
	forma: FormaDaTela
	/** O que abre a tela: título e subtítulo, o cabeçalho de entidade (avatar e nome) ou a capa de 180; `nenhum` com o cabeçalho de verdade à vista. */
	topo: 'cabecalho' | 'entidade' | 'capa' | 'nenhum'
	/** A fileira de indicadores: de 3 (anexo B, item 58), e a de 4 da aba Duda (task 130.5). */
	indicadores: 0 | 3 | 4
	abas: boolean
	/** O conteúdo da coluna principal. */
	principal: 'tabela' | 'linhas' | 'grade' | 'campos' | 'folha' | 'esteira'
	/** Linhas da tabela ou do painel; pares de campos no formulário. */
	linhas: number
	/** A largura da coluna da direita, como a tela passa ao `Colunas`; 0 é sem coluna. */
	lateral: 0 | 400 | 420 | 440 | 460
	/**
	 * A tabela sem o `Painel` em volta (125-D3, C-22): as quatro listas (A02, A03, B04, B02) trocaram o painel interno
	 * pelo invólucro da lista. Ausente, o painel de antes.
	 */
	semPainel?: true
}

const PADRAO: Record<FormaDaTela, DesenhoDoEsqueleto> = {
	lista: {
		forma: 'lista',
		topo: 'cabecalho',
		indicadores: 0,
		abas: true,
		principal: 'tabela',
		linhas: 8,
		lateral: 0,
	},
	detalhe: {
		forma: 'detalhe',
		topo: 'entidade',
		indicadores: 0,
		abas: true,
		principal: 'linhas',
		linhas: 6,
		lateral: 400,
	},
	formulario: {
		forma: 'formulario',
		topo: 'cabecalho',
		indicadores: 0,
		abas: false,
		principal: 'campos',
		linhas: 3,
		lateral: 420,
	},
	'visao-geral': {
		forma: 'visao-geral',
		topo: 'cabecalho',
		indicadores: 3,
		abas: false,
		principal: 'linhas',
		linhas: 6,
		lateral: 0,
	},
	painel: {
		forma: 'painel',
		topo: 'cabecalho',
		indicadores: 0,
		abas: false,
		principal: 'linhas',
		linhas: 5,
		lateral: 0,
	},
}

/** A forma sozinha vale o desenho padrão dela; o desenho pronto (de `ESQUELETO_DA_TELA`) passa como veio. */
export function desenhoDoEsqueleto(forma: FormaDaTela | DesenhoDoEsqueleto): DesenhoDoEsqueleto {
	return typeof forma === 'string' ? PADRAO[forma] : forma
}

function com(
	forma: FormaDaTela,
	ajustes: Partial<Omit<DesenhoDoEsqueleto, 'forma'>> = {},
): DesenhoDoEsqueleto {
	return { ...PADRAO[forma], ...ajustes }
}

/**
 * O desenho de cada tela que lê a API, pelo código do pen. Cada `conectadas/*Conectada.tsx` passa o
 * seu ao `EstadoDaTela`. As que não leem nada (B14, G06) não entram.
 */
export const ESQUELETO_DA_TELA = {
	// visões gerais: cabeçalho com seletor, 3 indicadores e a fila
	A01: com('visao-geral', { linhas: 3, lateral: 460 }),
	B01: com('visao-geral', { linhas: 6 }),
	C01: com('visao-geral', { principal: 'tabela', linhas: 8 }),
	// listas
	// 125-D (C-20): os três indicadores viraram uma linha de texto, e a linha não tem esqueleto de cartão
	// nas duas telas de leads da Gerente, o título e as abas de verdade ficam à vista, fora do esqueleto (task 130.1)
	A02: com('lista', { topo: 'nenhum', semPainel: true }),
	ESTEIRA: com('lista', { topo: 'nenhum', abas: false, principal: 'esteira' }),
	// a aba Tráfego (task 130.6): o título, as abas e os filtros à vista, os números e a tabela
	TRAFEGO: com('lista', { topo: 'nenhum', abas: false, indicadores: 3 }),
	// fora do pen (task 130.5): quatro números e o quadro
	DUDA: com('lista', { topo: 'nenhum', indicadores: 4, abas: false }),
	A03: com('lista', { semPainel: true }),
	B04: com('lista', { semPainel: true }),
	B02: com('lista', { semPainel: true }),
	B10: com('lista', { topo: 'capa', principal: 'grade', linhas: 6 }),
	A07: com('lista', { indicadores: 3 }),
	A09: com('lista', { indicadores: 3, abas: false }),
	A10: com('lista', { topo: 'entidade', abas: false }),
	A11: com('lista', { indicadores: 3 }),
	A15: com('lista', { indicadores: 3 }),
	// fora do pen (task 71): a lista do follow-up mensal, como a A02 sem abas
	FOLLOW_UPS: com('lista', { indicadores: 3, abas: false }),
	// a fila do financeiro (task 69): sem nó no pen, cabeçalho, abas e a tabela
	FINANCEIRO: com('lista', { indicadores: 0 }),
	// metas e desempenho (task 73): sem nó no pen, três indicadores e a tabela, sem abas
	DESEMPENHO: com('lista', { indicadores: 3, abas: false }),
	// painéis de linhas
	B11: com('painel', { linhas: 5 }),
	A12: com('painel', { linhas: 8 }),
	// a central de notificações (task 23): sem nó no pen, cabeçalho, as duas abas e o painel de linhas
	G02: com('painel', { abas: true, linhas: 8 }),
	// a fila das pré-aprovações do app (task 29, frente 4, UDoEj): cabeçalho e o painel das linhas
	PRE_APROVACOES: com('painel', { linhas: 3 }),
	// detalhes
	A04: com('detalhe', { linhas: 7 }),
	B16: com('detalhe', { linhas: 7 }),
	A06: com('detalhe', { abas: false, lateral: 420 }),
	B08: com('detalhe'),
	A16: com('detalhe', { abas: false, linhas: 5, lateral: 420 }),
	C02: com('detalhe'),
	C03: com('detalhe', { abas: false, principal: 'folha', lateral: 400 }),
	B09: com('detalhe', { topo: 'cabecalho', abas: false, linhas: 7, lateral: 440 }),
	// formulários
	B07: com('formulario', { principal: 'linhas', linhas: 3, lateral: 420 }),
	C04: com('formulario', { linhas: 3, lateral: 420 }),
	C05: com('formulario', { linhas: 2, lateral: 420 }),
	C06: com('formulario', { indicadores: 3, lateral: 440 }),
	G04: com('formulario', { linhas: 3, lateral: 400 }),
	// Meu perfil (task 92): sem nó no pen, a casca da G04 com uma linha
	MEU_PERFIL: com('formulario', { linhas: 1, lateral: 400 }),
	G05: com('formulario', { linhas: 3, lateral: 420 }),
	EMPREENDIMENTO: com('formulario', { linhas: 4, lateral: 420 }),
	UNIDADE: com('formulario', { linhas: 3, lateral: 0 }),
} as const satisfies Record<string, DesenhoDoEsqueleto>

export type TelaComEsqueleto = keyof typeof ESQUELETO_DA_TELA
