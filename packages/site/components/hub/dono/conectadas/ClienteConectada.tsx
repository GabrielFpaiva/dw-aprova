'use client'

import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useLeitura } from '@/lib/hub/api'
import { data, diaMes, dinheiro, iniciais as iniciaisDe } from '@/lib/hub/formatar'
import { destinoDeAbrirNegociacao } from '@/lib/hub/negociacaoDoCliente'
import { NAVBAR_DO_CORRETOR } from '../../corretor/conectadas/navbar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { ETAPA_CLIENTE, type EtapaCliente, rotuloNoCabecalho } from '../../etapas'
import { AvisoEmConstrucao } from '../../perfil/EmConstrucao'
import { type AbaCliente, Cliente } from '../Cliente'
import { NAVBAR_DO_DONO } from '../navbar'
import { type PassoDaJornada, TITULO_DO_PASSO } from './jornada'

/** O que `GET /hub/admin/clientes/:id` devolve (DetalheDoClienteOutputSchema, na API). */
interface DetalheLido {
	cliente: {
		id: string
		nome: string
		cpf: string
		telefone: string | null
		desdeEm: Date
		etapa: EtapaCliente
	}
	contagem: { interesses: number; documentos: number; visitas: number; historico: number }
	jornada: {
		passo: PassoDaJornada
		estado: 'feito' | 'atual' | 'futuro'
		em: Date | null
		detalhe: string | null
	}[]
	responsaveis: { papel: 'CORRETOR' | 'CORRESPONDENTE'; nome: string }[]
	unidade: {
		empreendimentoId: string
		empreendimento: string
		bloco: string
		numero: string
		andar: number
		quartos: number
		metragem: string
		valor: string
		estado: string
	} | null
}

/** Como a situação da unidade se lê do ponto de vista deste cliente. */
const SITUACAO_DA_UNIDADE: Record<string, string> = {
	EM_NEGOCIACAO: 'Bloqueada para este cliente',
	RESERVADA: 'Reservada para este cliente',
	VENDIDA: 'Vendida',
	DISPONIVEL: 'Disponível',
	BLOQUEADA: 'Bloqueada pela administração',
}

/**
 * A04 na visão do Dono (D05, só leitura) e B16 (corretor, só a carteira dele — a API recorta) ligadas à API. As abas
 * além de "Resumo" não têm desenho nesta task: a tela mostra o resumo.
 */
export function ClienteConectada({
	id,
	iniciais,
	doCorretor = false,
}: {
	id: string
	iniciais: string
	doCorretor?: boolean
}) {
	const [aba, setAba] = useState<AbaCliente>('RESUMO')
	const leitura = useLeitura<DetalheLido>(`/hub/admin/clientes/${id}`)
	const navbar = {
		ativa: 'clientes' as const,
		iniciais,
		...(doCorretor
			? {
					...NAVBAR_DO_CORRETOR,
					// Lacuna 3: o cliente do Hub não tem o app, então o interesse sai daqui.
					acao: {
						rotulo: 'Registrar interesse',
						icone: Plus,
						aoClicar: () => {
							window.location.href = `/dwhub/imoveis?cliente=${id}`
						},
					},
				}
			: NAVBAR_DO_DONO),
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { cliente, contagem, jornada, responsaveis, unidade } = leitura.dados
	const destino = destinoDeAbrirNegociacao(cliente.etapa, id)
	const dados = [`CPF ${cliente.cpf}`, cliente.telefone, `cliente desde ${data(cliente.desdeEm)}`]
		.filter(Boolean)
		.join('  ·  ')
	return (
		<Cliente
			iniciaisUsuario={iniciais}
			doCorretor={doCorretor}
			doDono={!doCorretor}
			// Quem inicia negociação é o corretor da carteira; o administrador não tem essa tela. Antes
			// da unidade escolhida, ou com negociação viva, a B07 não teria o que confirmar.
			aoAbrirNegociacao={
				doCorretor && destino
					? () => {
							window.location.href = destino
						}
					: undefined
			}
			cliente={{
				nome: cliente.nome,
				iniciais: iniciaisDe(cliente.nome),
				dados,
				etapa: rotuloNoCabecalho(cliente.etapa, ETAPA_CLIENTE[cliente.etapa]),
			}}
			contagem={{
				INTERESSES: contagem.interesses,
				DOCUMENTOS: contagem.documentos,
				VISITAS: contagem.visitas,
				HISTORICO: contagem.historico,
			}}
			abaAtiva={aba}
			aoTrocarAba={setAba}
			conteudoDaAba={aba === 'RESUMO' ? undefined : <AvisoEmConstrucao id="abas-do-cliente" />}
			jornada={jornada.map(p => ({
				titulo: TITULO_DO_PASSO[p.passo],
				detalhe: [p.em ? diaMes(p.em) : null, p.detalhe].filter(Boolean).join(' · ') || '—',
				estado: p.estado,
			}))}
			responsaveis={responsaveis.map(r => ({
				papel: r.papel === 'CORRETOR' ? 'Corretor' : 'Correspondente',
				nome: r.nome,
				iniciais: iniciaisDe(r.nome),
			}))}
			unidade={
				unidade
					? {
							// A página do empreendimento é do admin de imóveis; o corretor tem a B10.
							href: doCorretor ? '/dwhub/imoveis' : `/dwhub/imoveis/${unidade.empreendimentoId}`,
							dados: [
								{ rotulo: 'Empreendimento', valor: unidade.empreendimento },
								{
									rotulo: 'Unidade',
									valor: `${unidade.bloco} · ${unidade.numero} · ${unidade.andar}º andar`,
								},
								{ rotulo: 'Metragem', valor: `${Number(unidade.metragem)} m² · ${unidade.quartos} quartos` },
								{ rotulo: 'Valor', valor: dinheiro(unidade.valor) },
								{ rotulo: 'Situação', valor: SITUACAO_DA_UNIDADE[unidade.estado] ?? unidade.estado },
							],
						}
					: null
			}
		/>
	)
}
