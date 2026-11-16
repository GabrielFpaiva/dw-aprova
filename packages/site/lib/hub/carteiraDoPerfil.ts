import type { Leitura } from './api'
import type { Perfil } from './perfil'

/** O pedaço de cada leitura que a carteira usa. Opcional: a API de antes pode não mandar o campo. */
export interface LeiturasDaCarteira {
	/** `GET /hub/corretor/leads?pagina=1`: a contagem não muda com a página. */
	leads?: Leitura<{ contagem?: Record<string, number> }>
	/** `GET /hub/corretor/clientes?pagina=1`. */
	clientes?: Leitura<{ pagina?: { total: number } }>
	/** `GET /hub/admin/equipe`. */
	equipe?: Leitura<{ indicadores?: { corretoresAtivos: number; correspondentesAtivos: number } }>
	/** `GET /hub/correspondente/visao-geral`: o `total` são os processos abertos dele. */
	processos?: Leitura<{ total?: number }>
}

export type ItemDaCarteira = { rotulo: string; valor: string }

function valor<T>(leitura: Leitura<T> | undefined, ler: (dados: T) => number | undefined): string {
	if (!leitura || leitura.estado === 'erro') return '—'
	if (leitura.estado === 'carregando') return '…'
	const n = ler(leitura.dados)
	return n === undefined ? '—' : String(n)
}

/**
 * "Minha carteira" do Meu perfil (task 124), pelo papel. Os leads em aberto saem da `contagem`, e não do
 * `pagina.total`: a fila do corretor lista também os "Sem possibilidade", que já se encerraram.
 */
export function carteiraDoPerfil(
	papel: Perfil['papel'] | undefined,
	l: LeiturasDaCarteira,
): ItemDaCarteira[] | undefined {
	switch (papel) {
		case 'CORRETOR':
			return [
				{
					rotulo: 'Leads em aberto',
					valor: valor(l.leads, d => d.contagem && d.contagem.TODOS - (d.contagem.SEM_POSSIBILIDADE ?? 0)),
				},
				{ rotulo: 'Clientes na carteira', valor: valor(l.clientes, d => d.pagina?.total) },
			]
		case 'GERENTE':
			return [
				{ rotulo: 'Corretores ativos', valor: valor(l.equipe, d => d.indicadores?.corretoresAtivos) },
				{
					rotulo: 'Correspondentes ativos',
					valor: valor(l.equipe, d => d.indicadores?.correspondentesAtivos),
				},
			]
		case 'CORRESPONDENTE':
			return [{ rotulo: 'Processos em andamento', valor: valor(l.processos, d => d.total) }]
		default:
			return undefined
	}
}
