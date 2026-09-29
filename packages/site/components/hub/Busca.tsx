import { Search } from 'lucide-react'
import type { KeyboardEvent } from 'react'

export interface BuscaProps {
	placeholder: string
	/** O pen instancia a C · Busca em 230 (navbar), 250, 300 e 340 de largura. */
	largura?: number
	valor?: string
	/**
	 * Toda busca de produto passa o seu: a que não filtra sai da tela em vez de levar ao "ainda não
	 * implementado" (supertask de 29/09, A6; `pendenciasEmUso.test.ts` trava). Opcional só para as
	 * stories, que desenham a tela sem estado.
	 */
	aoMudar?: (valor: string) => void
	/** O campo já abre com o foco: a busca dentro do chip "Cliente ou unidade" da A12 (task 20). */
	autoFoco?: boolean
	/** O teclado do campo: o chip da A12 fecha com Esc e Enter. */
	aoTeclar?: (evento: KeyboardEvent<HTMLInputElement>) => void
}

/** C · Busca (GJprx). */
export function Busca({ placeholder, largura = 340, valor, aoMudar, autoFoco, aoTeclar }: BuscaProps) {
	return (
		<label className="dwhub-busca" data-slot="busca" style={{ width: largura }}>
			<Search size={18} />
			<input
				type="search"
				placeholder={placeholder}
				aria-label={placeholder}
				value={valor}
				// biome-ignore lint/a11y/noAutofocus: só no chip da A12, que a pessoa acabou de abrir para digitar
				autoFocus={autoFoco}
				onChange={evento => aoMudar?.(evento.target.value)}
				onKeyDown={aoTeclar}
			/>
		</label>
	)
}
