import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Avatar } from './Avatar'

export interface CabecalhoEntidadeProps {
	/** Pessoa: avatar com iniciais. Coisa (empreendimento): ícone em caixa navy (A10). */
	iniciais?: string
	icone?: LucideIcon
	nome: string
	/** O selo ao lado do nome. */
	selo?: ReactNode
	/** "CPF •••.482.•••-••  ·  (83) 9••••-4821  ·  cliente desde 12/08/2026" */
	dados: string
	/** Botões da direita. */
	children?: ReactNode
}

/** Cartão de topo de um detalhe (A04 · Cabeçalho do cliente, faKoF). */
export function CabecalhoEntidade({
	iniciais,
	icone: Icone,
	nome,
	selo,
	dados,
	children,
}: CabecalhoEntidadeProps) {
	return (
		<header className="dwhub-entidade">
			{Icone ? (
				<span className="dwhub-entidade-icone">
					<Icone size={26} />
				</span>
			) : (
				<Avatar iniciais={iniciais ?? ''} tamanho={56} />
			)}
			<div className="dwhub-entidade-copy">
				<div className="dwhub-entidade-linha">
					<h1>{nome}</h1>
					{selo}
				</div>
				<p>{dados}</p>
			</div>
			<div className="dwhub-entidade-acoes">{children}</div>
		</header>
	)
}
