'use client'

import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { mesDoInstante, mesesDoSeletor } from '@/lib/hub/desempenho'
import { motivoDaFalha } from '@/lib/hub/falhas'
import {
	caminhoDoTrafego,
	lerFiltrosDoTrafego,
	opcoesDeCampanha,
	rotuloDoPeriodo,
	type TrafegoLido,
	trafegoNaTela,
} from '@/lib/hub/trafego'
import { useAgoraDoServidor } from '@/lib/hub/useAgora'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { Trafego } from '../Trafego'

/** A aba Tráfego (task 130.6) ligada à API. O mês e a campanha moram na URL. */
export function TrafegoConectada({ iniciais }: { iniciais: string }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	// a última leitura: o relógio do servidor e as campanhas servem também enquanto a próxima corre ou falha
	const [ultima, setUltima] = useState<TrafegoLido>()
	const agora = useAgoraDoServidor(ultima?.agora, 60_000)
	const filtros = lerFiltrosDoTrafego(consulta, agora)
	// 404 aqui é a API de antes, ainda sem a rota: passa sozinho, e a tela segue tentando
	const [semRota, setSemRota] = useState(false)
	const leitura = useLeitura<TrafegoLido>(caminhoDoTrafego(filtros), {
		manterAoTrocar: true,
		releSemDado: semRota,
	})
	if (leitura.estado === 'pronta' && leitura.dados !== ultima) setUltima(leitura.dados)
	const erro = leitura.estado === 'erro' ? leitura.erro : undefined
	const erroSemRota = motivoDaFalha(erro) === 'nao-encontrado'
	if (erro && erroSemRota !== semRota) setSemRota(erroSemRota)
	const corrente = mesDoInstante(agora)
	const mes = filtros.mes ?? corrente

	return (
		<EsmaeceAoRecarregar recarregando={leitura.estado === 'pronta' && leitura.recarregando}>
			<Trafego
				iniciais={iniciais}
				mes={{ id: mes, rotulo: rotuloDoPeriodo(mes, agora) }}
				meses={mesesDoSeletor(corrente).filter(m => m.id <= corrente)}
				campanha={{ escolhida: filtros.campanha, opcoes: opcoesDeCampanha(ultima?.opcoes ?? []) }}
				dados={leitura.estado === 'pronta' ? trafegoNaTela(leitura.dados, agora) : undefined}
				erro={erroSemRota ? new Error('API sem a rota do tráfego', { cause: erro }) : erro}
				aoTrocarMes={id => trocar({ mes: id === corrente ? null : id })}
				aoTrocarCampanha={id => trocar({ campanha: id || null })}
			/>
		</EsmaeceAoRecarregar>
	)
}
