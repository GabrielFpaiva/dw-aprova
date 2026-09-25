import { Search } from 'lucide-react'
import { acaoDaBusca, teclaAtivaBusca } from '@/lib/hub/acaoDaBusca'
import { type IdDaPendencia, pendente } from '@/lib/hub/pendencias'

export interface BuscaProps {
	placeholder: string
	/** O pen instancia a C · Busca em 230 (navbar), 250, 300 e 340 de largura. */
	largura?: number
	valor?: string
	aoMudar?: (valor: string) => void
	/** Sem `aoMudar`, o campo não filtra: leva à pendência (padrão `'busca-nas-listas'`). */
	pendencia?: IdDaPendencia
}

/** C · Busca (GJprx). */
export function Busca({ placeholder, largura = 340, valor, aoMudar, pendencia }: BuscaProps) {
	const acao = acaoDaBusca({ aoMudar, pendencia })
	return (
		<label className="dwhub-busca" data-slot="busca" style={{ width: largura }}>
			<Search size={18} />
			<input
				type="search"
				placeholder={placeholder}
				aria-label={placeholder}
				value={valor}
				onChange={acao.tipo === 'filtra' ? evento => aoMudar?.(evento.target.value) : undefined}
				onClick={acao.tipo === 'pendente' ? pendente(acao.id) : undefined}
				onKeyDown={
					acao.tipo === 'pendente'
						? evento => {
								if (teclaAtivaBusca(evento)) pendente(acao.id)()
							}
						: undefined
				}
				readOnly={acao.tipo === 'pendente'}
			/>
		</label>
	)
}
