/**
 * As consultas das telas do administrador (A01–A12). Uma por tela, cada uma devolvendo a
 * tela pronta. É o lado de leitura: nenhuma entidade, nenhuma escrita — ver
 * docs/superpowers/specs/2026-09-21-hub-admin-leitura-design.md.
 *
 * Não há Mock: a leitura é a consulta SQL, e um mock provaria o mock.
 */
export interface DecisaoPendenteLida {
	id: string
	negociacaoId: string
	tipo: 'TROCA_DE_UNIDADE' | 'CANCELAMENTO'
	cliente: string
	unidadeAtual: string
	unidadeNova: string | null
	motivo: string
	solicitante: string
	criadaEm: Date
}

export interface VisaoGeralLida {
	negociacoesAtivas: { total: number; iniciadasNaSemana: number }
	vendas: { noMes: number; noMesAnterior: number }
	decisoes: DecisaoPendenteLida[]
}

export abstract class LeiturasDoHub {
	abstract visaoGeral(agora: Date): Promise<VisaoGeralLida>
}
