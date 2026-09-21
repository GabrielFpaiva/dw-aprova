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

export const ESTADOS_DA_FILA = [
	'NOVO',
	'CONTATO_PENDENTE',
	'CONTATO_REALIZADO',
	'EM_AVALIACAO',
	'RECUPERADO',
] as const
export type EstadoNaFila = (typeof ESTADOS_DA_FILA)[number]

export interface FilaDeLeadsLida {
	indicadores: {
		naFila: number
		novosNaSemana: number
		contatoPendente: number
		/** Em CONTATO_PENDENTE há mais de 2 dias — o "vencendo o prazo" (prazo não existe; ver a spec). */
		contatoParado: number
		recuperadosNoMes: number
		/** % de RECUPERADO entre os que já passaram do contato. */
		recuperadosSobreContatados: number
	}
	contagem: Record<'TODOS' | EstadoNaFila, number>
	leads: {
		id: string
		clienteId: string
		nome: string
		cpf: string
		/** Sem fonte no domínio — ver a spec. */
		motivo: null
		corretor: string | null
		desdeEm: Date
		estado: EstadoNaFila
	}[]
}

export abstract class LeiturasDoHub {
	abstract visaoGeral(agora: Date): Promise<VisaoGeralLida>
	abstract filaDeLeads(agora: Date, estado?: EstadoNaFila): Promise<FilaDeLeadsLida>
}
