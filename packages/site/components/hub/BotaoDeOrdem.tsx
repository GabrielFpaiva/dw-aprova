import { ArrowDownWideNarrow, ArrowUpNarrowWide } from 'lucide-react'
import { type OrdemDosLeads, outraOrdem, rotuloDaOrdem } from '@/lib/hub/ordemDosLeads'
import { Botao } from './Botao'

export interface BotaoDeOrdemProps {
	/** A ordem escolhida (a da URL): o botão diz em que ordem a lista está. */
	ordem: OrdemDosLeads
	/** Recebe a outra ordem: um clique troca. */
	aoTrocar?: (nova: OrdemDosLeads) => void
}

/**
 * O botão "Mais recentes / Mais antigos" das listas de leads (A02 e B02, pedido da Jhulyenne em 17/11). Um clique
 * inverte a lista, sem abrir menu. Mora no cabeçalho, junto dos filtros, com o secundário da tela (o mesmo do
 * "Selecionar"); fora do pen.
 */
export function BotaoDeOrdem({ ordem, aoTrocar }: BotaoDeOrdemProps) {
	const outra = outraOrdem(ordem)
	return (
		<span data-slot="ordem-da-lista" data-ordem={ordem}>
			<Botao
				variante="secundario"
				icone={ordem === 'RECENTES' ? ArrowDownWideNarrow : ArrowUpNarrowWide}
				dica={`Mostrar os ${rotuloDaOrdem(outra).toLowerCase()} primeiro`}
				aoClicar={() => aoTrocar?.(outra)}
			>
				{rotuloDaOrdem(ordem)}
			</Botao>
		</span>
	)
}
