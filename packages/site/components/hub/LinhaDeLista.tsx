import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { Avatar } from './Avatar'
import { Selo, type TomSelo } from './Selo'

export interface LinhaDeListaProps {
	iniciais: string
	titulo: string
	/** Sem ele, só o título (a fila das pré-aprovações, UDoEj, esconde o CPF da linha). */
	detalhe?: string
	/** "há 2 dias" */
	quando: string
	selo: { tom: TomSelo; rotulo: string }
	href?: string
}

/**
 * C · Linha de lista (D5HeD): avatar, título e detalhe, o tempo, o selo e a seta. É a linha da
 * fila do dia da B01 e das listas de cliente do corretor.
 */
export function LinhaDeLista({ iniciais, titulo, detalhe, quando, selo, href }: LinhaDeListaProps) {
	const conteudo = (
		<>
			<Avatar iniciais={iniciais} />
			<span className="dwhub-linha-acao-copy">
				<strong>{titulo}</strong>
				{detalhe ? <span>{detalhe}</span> : null}
			</span>
			<span className="dwhub-decisao-meta">{quando}</span>
			<Selo tom={selo.tom}>{selo.rotulo}</Selo>
			<ChevronRight size={18} className="dwhub-linha-seta" />
		</>
	)
	return href ? (
		<Link className="dwhub-linha-acao" data-slot="linha" data-respiro="14" href={href}>
			{conteudo}
		</Link>
	) : (
		<div className="dwhub-linha-acao" data-respiro="14">
			{conteudo}
		</div>
	)
}
