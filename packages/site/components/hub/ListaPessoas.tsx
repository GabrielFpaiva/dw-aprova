import { Avatar } from './Avatar'

export interface PessoaResponsavel {
	papel: string
	nome: string
	iniciais: string
}

/**
 * "Quem cuida" (A04 · Itens, f80A16): avatar 36, papel, nome e a ação "Trocar". Sem `trocavel`, a
 * lista só mostra quem é (B16): trocar responsável é redistribuição, que é do Gerente.
 */
export function ListaPessoas({
	pessoas,
	aoTrocar,
	trocavel = true,
}: {
	pessoas: PessoaResponsavel[]
	aoTrocar?: (papel: string) => void
	trocavel?: boolean
}) {
	return (
		<div className="dwhub-lista">
			{pessoas.map(pessoa => (
				<div key={pessoa.papel} className="dwhub-pessoa">
					<Avatar iniciais={pessoa.iniciais} tamanho={36} />
					<span className="dwhub-pessoa-copy">
						<span>{pessoa.papel}</span>
						<strong>{pessoa.nome}</strong>
					</span>
					{trocavel ? (
						<button
							type="button"
							className="dwhub-link"
							data-slot="link"
							onClick={() => aoTrocar?.(pessoa.papel)}
						>
							Trocar
						</button>
					) : null}
				</div>
			))}
		</div>
	)
}
