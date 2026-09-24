import { Check, CircleAlert, Loader, type LucideIcon, MessageSquare, Pause, Send } from 'lucide-react'

/**
 * `feito`: passo concluído (check verde). `atual`: em andamento (loader azul). `pendente`: o que
 * ainda falta (envio, apagado). `pausa`: esperando o titular. `comentario`: nota interna.
 * `falha`: o envio que não chegou.
 */
export type TomDoHistorico = 'feito' | 'atual' | 'pendente' | 'pausa' | 'comentario' | 'falha'

export interface ItemDoHistorico {
	id: string
	rotulo: string
	/** "10/09", ou "pendente" no passo que falta. */
	quando: string
	tom: TomDoHistorico
	/** O comentário, o que se espera do titular, a resposta enviada. */
	texto?: string
	/** Troca o ícone do tom: o passo "Identidade confirmada" ainda pendente usa o escudo. */
	icone?: LucideIcon
}

const ICONE = {
	feito: Check,
	atual: Loader,
	pendente: Send,
	pausa: Pause,
	comentario: MessageSquare,
	falha: CircleAlert,
} as const

/** A16 · Histórico do atendimento (Itens): uma linha por passo, com a marca de 22 à esquerda. */
export function Historico({ itens }: { itens: ItemDoHistorico[] }) {
	return (
		<ol className="dwhub-lista">
			{itens.map(item => {
				const Icone = item.icone ?? ICONE[item.tom]
				return (
					<li key={item.id} className="dwhub-historico-item">
						<span className="dwhub-historico-marca" data-tom={item.tom}>
							<Icone size={12} strokeWidth={item.tom === 'feito' ? 3 : 2} />
						</span>
						<span className="dwhub-historico-copy">
							{item.rotulo}
							{item.texto ? <p>{item.texto}</p> : null}
						</span>
						<span className="dwhub-historico-quando" data-tom={item.tom}>
							{item.quando}
						</span>
					</li>
				)
			})}
		</ol>
	)
}
