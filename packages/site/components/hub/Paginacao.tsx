import { type EstadoDaPaginacao, estadoDaPaginacao, type PaginaDaLista } from '@/lib/hub/paginacao'
import { Botao } from './Botao'

export interface PaginacaoProps {
	pagina: PaginaDaLista | undefined
	/** A A12 conta eventos; as outras listas, sem unidade. */
	unidade?: string
	aoIrPara?: (pagina: number) => void
}

/**
 * C · Paginação (u3vQjz, task 42): abaixo da tabela, "Mostrando 51–100 de 132" e os botões Anterior e
 * Próxima, desligados na primeira e na última página. Só aparece quando a lista passa de uma página.
 */
export function Paginacao({ pagina, unidade, aoIrPara }: PaginacaoProps) {
	const estado: EstadoDaPaginacao | null = estadoDaPaginacao(pagina, unidade)
	if (!estado) return null
	return (
		<nav className="dwhub-paginacao" aria-label="Páginas da lista">
			<p>{estado.texto}</p>
			<div className="dwhub-paginacao-botoes">
				<Botao
					variante="secundario"
					desabilitado={estado.anterior === null}
					aoClicar={() => estado.anterior !== null && aoIrPara?.(estado.anterior)}
				>
					Anterior
				</Botao>
				<Botao
					variante="secundario"
					desabilitado={estado.proxima === null}
					aoClicar={() => estado.proxima !== null && aoIrPara?.(estado.proxima)}
				>
					Próxima
				</Botao>
			</div>
		</nav>
	)
}
