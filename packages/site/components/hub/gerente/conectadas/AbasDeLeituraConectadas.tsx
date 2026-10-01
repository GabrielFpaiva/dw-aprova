'use client'

import {
	ALVO_DO_HISTORICO,
	type AlvoDoHistorico,
	caminhoDoHistorico,
	eventoNaAba,
	type HistoricoLido,
	type InteresseLido,
	interesseNaAba,
	type VisitaLida,
	visitaNaAba,
} from '@/lib/hub/abasDeLeitura'
import { useLeitura } from '@/lib/hub/api'
import { caminhoDosInteressesDoCliente } from '@/lib/hub/negociacaoDoCliente'
import { AbaHistorico, AbaInteresses, AbaVisitas } from '../../AbasDeLeitura'
import { EstadoNaAba } from '../../EstadoDaTela'

/**
 * As abas de leitura ligadas à API. Servem ao cliente (D05 do Gerente, B16 do corretor — a API recorta
 * pela carteira) e à negociação do corretor (B08). A rota decide o recorte: `/hub/admin/clientes/:id`
 * ou `/hub/admin/negociacoes/:id`.
 */

export function InteressesDoClienteConectada({ clienteId }: { clienteId: string }) {
	const leitura = useLeitura<{ interesses: InteresseLido[] }>(caminhoDosInteressesDoCliente(clienteId))
	if (leitura.estado !== 'pronta')
		return <EstadoNaAba erro={leitura.estado === 'erro' ? leitura.erro : undefined} />
	return <AbaInteresses interesses={leitura.dados.interesses.map(interesseNaAba)} />
}

export function VisitasConectada({ de, id }: { de: 'clientes' | 'negociacoes'; id: string }) {
	const leitura = useLeitura<{ visitas: VisitaLida[] }>(`/hub/admin/${de}/${id}/visitas`)
	if (leitura.estado !== 'pronta')
		return <EstadoNaAba erro={leitura.estado === 'erro' ? leitura.erro : undefined} />
	return (
		<AbaVisitas
			subtitulo={
				de === 'clientes'
					? 'Todas as visitas do cliente, da mais nova'
					: 'As visitas à unidade desta negociação, da mais nova'
			}
			visitas={leitura.dados.visitas.map(visitaNaAba)}
		/>
	)
}

export function HistoricoConectada({ de, id }: { de: AlvoDoHistorico; id: string }) {
	const alvo = ALVO_DO_HISTORICO[de]
	const leitura = useLeitura<HistoricoLido>(caminhoDoHistorico(de, id))
	if (leitura.estado !== 'pronta')
		return <EstadoNaAba erro={leitura.estado === 'erro' ? leitura.erro : undefined} />
	return (
		<AbaHistorico
			subtitulo={alvo.subtitulo}
			total={leitura.dados.total}
			eventos={leitura.dados.eventos.map(eventoNaAba)}
		/>
	)
}
