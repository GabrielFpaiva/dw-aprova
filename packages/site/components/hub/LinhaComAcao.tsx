import type { LucideIcon } from 'lucide-react'
import { LinkDeAcao } from './LinkDeAcao'

export interface LinhaComAcaoProps {
	icone: LucideIcon
	tom: 'danger' | 'warn' | 'green' | 'info'
	titulo: string
	detalhe: string
	/** "há 6 d" */
	quando: string
	/** `carregando`: a ação em andamento, com o anel ao lado do rótulo. */
	acao: { rotulo: string; aoClicar?: () => void; carregando?: boolean }
}

/** Linha com ícone tonal 32, texto, quando e um link de ação (A09 · Unidades bloqueadas, d3BDyX). */
export function LinhaComAcao({ icone: Icone, tom, titulo, detalhe, quando, acao }: LinhaComAcaoProps) {
	return (
		<div className="dwhub-linha-acao">
			<span className="dwhub-icone-tonal" data-tom={tom} data-tamanho="32">
				<Icone size={16} />
			</span>
			<span className="dwhub-linha-acao-copy">
				<strong>{titulo}</strong>
				<span>{detalhe}</span>
			</span>
			<span className="dwhub-decisao-meta">{quando}</span>
			<LinkDeAcao aoClicar={acao.aoClicar} carregando={acao.carregando}>
				{acao.rotulo}
			</LinkDeAcao>
		</div>
	)
}
