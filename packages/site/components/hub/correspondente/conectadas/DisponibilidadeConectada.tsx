'use client'

import { Pause } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { mensagemAoSalvar } from '@/lib/hub/falhas'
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

/** O que `GET /notificacoes/preferencias` devolve (`PreferenciasSchema`, na API). */
interface Preferencias {
	emailPorTipo: Record<string, boolean>
	frequencia: string
}

/**
 * C06 ligada à API. Pausar e retomar é `PATCH /equipe/:id/disponibilidade`, no próprio registro.
 * "Avisar por e-mail a cada novo processo" é a preferência `PROCESSO_ATRIBUIDO` da G04: o `PUT`
 * manda o mapa inteiro que o `GET` trouxe, com essa chave invertida — a API exige todas.
 */
export function DisponibilidadeConectada({ iniciais, id }: { iniciais: string; id: string }) {
	const leitura = useLeitura<DisponibilidadeLida>('/hub/correspondente/disponibilidade')
	const preferencias = useLeitura<Preferencias>('/notificacoes/preferencias')
	const [salvando, setSalvando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()
	const navbar = {
		ativa: 'visao-geral' as const,
		iniciais,
		...NAVBAR_DO_CORRESPONDENTE,
		acao: { rotulo: 'Pausar recebimento', icone: Pause },
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.C06}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const d = leitura.dados
	async function alternar() {
		setSalvando(true)
		setErro(undefined)
		try {
			await chamarApi(`/equipe/${id}/disponibilidade`, {
				metodo: 'PATCH',
				corpo: { disponivel: !d.disponivel },
			})
			leitura.recarregar()
		} catch (e) {
			setErro(mensagemAoSalvar(e))
		} finally {
			setSalvando(false)
		}
	}

	const avisarPorEmail =
		preferencias.estado === 'pronta' ? (preferencias.dados.emailPorTipo.PROCESSO_ATRIBUIDO ?? null) : null
	async function alternarAvisarPorEmail() {
		if (preferencias.estado !== 'pronta') return
		const atuais = preferencias.dados
		setSalvando(true)
		setErro(undefined)
		try {
			await chamarApi('/notificacoes/preferencias', {
				metodo: 'PUT',
				corpo: {
					...atuais,
					emailPorTipo: {
						...atuais.emailPorTipo,
						PROCESSO_ATRIBUIDO: !atuais.emailPorTipo.PROCESSO_ATRIBUIDO,
					},
				},
			})
			preferencias.recarregar()
		} catch (e) {
			setErro(mensagemAoSalvar(e))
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
						: // A conta vai da chegada à análise à primeira resposta, conforme ou não (MinhaDisponibilidade
							// na API): "à conformidade", como no pen, prometia outra medida.
							'da análise à primeira resposta',
			}}
			disponivel={d.disponivel}
			avisarPorEmail={avisarPorEmail}
			aoAlternarAvisarPorEmail={alternarAvisarPorEmail}
			salvando={salvando}
			erro={erro}
			aoAlternarDisponivel={alternar}
			maiorCarga={d.maiorCarga}
			equipe={d.equipe.map(p => ({ ...p, iniciais: iniciaisDe(p.nome) }))}
		/>
	)
}
