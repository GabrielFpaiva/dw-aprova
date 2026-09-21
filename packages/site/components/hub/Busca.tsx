import { Search } from 'lucide-react'

export interface BuscaProps {
	placeholder: string
	/** O pen instancia a C · Busca em 230 (navbar), 250, 300 e 340 de largura. */
	largura?: number
	valor?: string
	aoMudar?: (valor: string) => void
}

/** C · Busca (GJprx). */
export function Busca({ placeholder, largura = 340, valor, aoMudar }: BuscaProps) {
	return (
		<label className="dwhub-busca" data-slot="busca" style={{ width: largura }}>
			<Search size={18} />
			<input
				type="search"
				placeholder={placeholder}
				aria-label={placeholder}
				value={valor}
				onChange={aoMudar ? evento => aoMudar(evento.target.value) : undefined}
			/>
		</label>
	)
}
