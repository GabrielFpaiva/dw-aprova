'use client'

import { Plus } from 'lucide-react'
import { useLeitura } from '@/lib/hub/api'
import { data, diaMes, dinheiro, iniciais as iniciaisDe } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { ETAPA_CLIENTE, type EtapaCliente } from '../../etapas'
import { Cliente } from '../Cliente'

type Passo =
	| 'INTERESSE_RECEBIDO'
	| 'CONTATO_REALIZADO'
	| 'VISITA_AGENDADA'
	| 'UNIDADE_ESCOLHIDA'
	| 'NEGOCIACAO_INICIADA'
	| 'FINANCIAMENTO'
	| 'CONTRATO_ASSINADO'
	| 'IMOVEL_ENTREGUE'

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
	jornada: { passo: Passo; estado: 'feito' | 'atual' | 'futuro'; em: Date | null; detalhe: string | null }[]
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

const TITULO_DO_PASSO: Record<Passo, string> = {
	INTERESSE_RECEBIDO: 'Interesse recebido',
	CONTATO_REALIZADO: 'Contato realizado',
	VISITA_AGENDADA: 'Visita agendada',
	UNIDADE_ESCOLHIDA: 'Cliente escolheu a unidade',
	NEGOCIACAO_INICIADA: 'Negociação iniciada',
	FINANCIAMENTO: 'Financiamento em andamento',
	CONTRATO_ASSINADO: 'Contrato assinado',
	IMOVEL_ENTREGUE: 'Imóvel entregue',
}

/** Como a situação da unidade se lê do ponto de vista deste cliente. */
const SITUACAO_DA_UNIDADE: Record<string, string> = {
	EM_NEGOCIACAO: 'Bloqueada para este cliente',
	RESERVADA: 'Reservada para este cliente',
	VENDIDA: 'Vendida',
	DISPONIVEL: 'Disponível',
	BLOQUEADA: 'Bloqueada pela administração',
}

/** A04 ligada à API. As abas além de "Resumo" não têm desenho nesta task: a tela mostra o resumo. */
export function ClienteConectada({ id, iniciais }: { id: string; iniciais: string }) {
	const leitura = useLeitura<DetalheLido>(`/hub/admin/clientes/${id}`)
	const navbar = { ativa: 'clientes' as const, iniciais, acao: { rotulo: 'Nova ação', icone: Plus } }
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const { cliente, contagem, jornada, responsaveis, unidade } = leitura.dados
	const dados = [`CPF ${cliente.cpf}`, cliente.telefone, `cliente desde ${data(cliente.desdeEm)}`]
		.filter(Boolean)
		.join('  ·  ')
	return (
		<Cliente
			iniciaisUsuario={iniciais}
			cliente={{
				nome: cliente.nome,
				iniciais: iniciaisDe(cliente.nome),
				dados,
				etapa: ETAPA_CLIENTE[cliente.etapa],
			}}
			contagem={{
				INTERESSES: contagem.interesses,
				DOCUMENTOS: contagem.documentos,
				VISITAS: contagem.visitas,
				HISTORICO: contagem.historico,
			}}
			abaAtiva="RESUMO"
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
							href: `/dwhub/imoveis/${unidade.empreendimentoId}`,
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
