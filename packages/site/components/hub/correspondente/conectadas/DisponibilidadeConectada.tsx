'use client'

import { Pause } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { iniciais as iniciaisDe } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { Disponibilidade } from '../Disponibilidade'
import { NAVBAR_DO_CORRESPONDENTE } from './navbar'

/** O que `GET /hub/correspondente/disponibilidade` devolve (MinhaDisponibilidadeOutputSchema, na API). */
interface DisponibilidadeLida {
	disponivel: boolean
	processosAtivos: number
	maiorCarga: boolean
	concluidosNoMes: number
	mediaConcluidosDaEquipe: number
	tempoMedioDeAnaliseDias: number | null
	equipe: { id: string; nome: string; processos: number; voce: boolean }[]
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** C06 ligada à API. Pausar e retomar é `PATCH /equipe/:id/disponibilidade`, no próprio registro. */
export function DisponibilidadeConectada({ iniciais, id }: { iniciais: string; id: string }) {
	const leitura = useLeitura<DisponibilidadeLida>('/hub/correspondente/disponibilidade')
	const [salvando, setSalvando] = useState(false)
	const navbar = {
		ativa: 'visao-geral' as const,
		iniciais,
		...NAVBAR_DO_CORRESPONDENTE,
		acao: { rotulo: 'Pausar recebimento', icone: Pause },
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const d = leitura.dados
	async function alternar() {
		setSalvando(true)
		try {
			await chamarApi(`/equipe/${id}/disponibilidade`, {
				metodo: 'PATCH',
				corpo: { disponivel: !d.disponivel },
			})
			leitura.recarregar()
		} finally {
			setSalvando(false)
		}
	}

	return (
		<Disponibilidade
			iniciais={iniciais}
			perfilHref={NAVBAR_DO_CORRESPONDENTE.perfilHref}
			perfilRotulo={NAVBAR_DO_CORRESPONDENTE.perfilRotulo}
			processosAtivos={{
				valor: d.processosAtivos,
				detalhe: d.maiorCarga ? 'maior carga da equipe' : 'abaixo da maior carga da equipe',
			}}
			concluidosNoMes={{ valor: d.concluidosNoMes, detalhe: `média da equipe: ${d.mediaConcluidosDaEquipe}` }}
			tempoMedio={{
				valor: d.tempoMedioDeAnaliseDias === null ? '—' : plural(d.tempoMedioDeAnaliseDias, 'dia', 'dias'),
				detalhe:
					d.tempoMedioDeAnaliseDias === null
						? 'nenhum processo saiu da análise ainda'
						: 'da análise ao retorno da Caixa',
			}}
			disponivel={d.disponivel}
			avisarPorEmail={null}
			foraDoHorario={null}
			salvando={salvando}
			aoAlternarDisponivel={alternar}
			maiorCarga={d.maiorCarga}
			equipe={d.equipe.map(p => ({ ...p, iniciais: iniciaisDe(p.nome) }))}
		/>
	)
}
