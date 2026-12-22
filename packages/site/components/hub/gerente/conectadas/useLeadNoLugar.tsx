'use client'

import { Ban, ShieldCheck } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { chamarApi } from '@/lib/hub/api'
import {
	encerramentoFechaODialogo,
	mensagemDoContato,
	mensagemDoEncerramentoDoLead,
} from '@/lib/hub/errosDoLead'
import type { DestinosDoForcar } from '@/lib/hub/forcarEtapa'
import { useAcao } from '@/lib/hub/useAcao'
import { useForcarEtapa } from '@/lib/hub/useForcarEtapa'
import { confirmarLiberacao, rotuloDoContato } from '../../corretor/conectadas/LeadsConectada'
import type { EstadoDoLead } from '../../corretor/Leads'
import { Dialogo } from '../../Dialogo'
import { DialogoDeForcarEtapa } from '../../DialogoDeForcarEtapa'
import { DialogoDeMotivo } from '../../DialogoDeMotivo'
import type { ItemDoMenu } from '../../MenuDaLinha'

/**
 * O lead da A02 com o que a gerente faz nele no lugar do corretor (21/12, pedido da Jhulyenne). Os campos vêm
 * da `GET /hub/gerente/leads`; a API de antes não os manda, e a linha fica sem as ações.
 */
export interface LeadNoLugarDaGerente {
	id: string
	cliente: string
	estado: EstadoDoLead
	proximoContato?: EstadoDoLead | null
	podeEncerrar?: boolean
	podeLiberar?: boolean
	forcar?: DestinosDoForcar
}

export interface AcoesNoLugarDaGerente {
	contato: (lead: LeadNoLugarDaGerente, proximo: EstadoDoLead) => void
	liberar: (lead: LeadNoLugarDaGerente) => void
	avancar: (lead: LeadNoLugarDaGerente) => void
	voltar: (lead: LeadNoLugarDaGerente) => void
	encerrar: (lead: LeadNoLugarDaGerente) => void
}

/**
 * Os itens do ⋯ da linha que a gerente ganha (21/12): o contato e o "Liberar" da B02, o "Avançar para…" e o
 * "Voltar para…" com os destinos da API, e o "Sem possibilidade" por último, em vermelho, como o "Encerrar" da B02.
 */
export function itensDoLeadNoLugar(lead: LeadNoLugarDaGerente, acoes: AcoesNoLugarDaGerente): ItemDoMenu[] {
	const itens: ItemDoMenu[] = []
	const proximo = lead.proximoContato ?? null
	const rotulo = rotuloDoContato(lead.estado, proximo)
	if (proximo && rotulo) itens.push({ id: 'CONTATO', rotulo, aoEscolher: () => acoes.contato(lead, proximo) })
	if (lead.podeLiberar)
		itens.push({ id: 'LIBERAR', rotulo: 'Liberar continuação', aoEscolher: () => acoes.liberar(lead) })
	if ((lead.forcar?.avancar.length ?? 0) > 0)
		itens.push({ id: 'AVANCAR_PARA', rotulo: 'Avançar para…', aoEscolher: () => acoes.avancar(lead) })
	if ((lead.forcar?.voltar.length ?? 0) > 0)
		itens.push({ id: 'VOLTAR_PARA', rotulo: 'Voltar para…', aoEscolher: () => acoes.voltar(lead) })
	if (lead.podeEncerrar)
		itens.push({
			id: 'SEM_POSSIBILIDADE',
			rotulo: 'Sem possibilidade',
			perigo: true,
			aoEscolher: () => acoes.encerrar(lead),
		})
	return itens
}

/**
 * O estado das ações de lead que a gerente faz no lugar do corretor, na A02: o contato (sem diálogo, como na
 * B02), o "Liberar" com o motivo, o "Sem possibilidade" com a confirmação e o forçar de etapa. Cada uma relê a
 * fila e avisa; as recusas de linha velha releem e fecham, como na B02.
 */
export function useLeadNoLugar(opcoes: {
	/** A releitura da fila que diz se releu (`recarregarComResultado`). */
	recarregar: () => Promise<boolean>
	avisar: (texto: string) => void
	focoDeRetorno: () => HTMLElement | null
}) {
	const { recarregar, avisar, focoDeRetorno } = opcoes
	const forcar = useForcarEtapa('lead', null, recarregar, avisar)
	const contato = useAcao(mensagemDoContato)
	const [doForcar, setDoForcar] = useState<LeadNoLugarDaGerente | null>(null)
	const [liberando, setLiberando] = useState<LeadNoLugarDaGerente | null>(null)
	const [motivo, setMotivo] = useState('')
	const [encerrando, setEncerrando] = useState<LeadNoLugarDaGerente | null>(null)
	const [enviando, setEnviando] = useState(false)
	const [erroNoDialogo, setErroNoDialogo] = useState<string | undefined>()
	const [erroNaTela, setErroNaTela] = useState<string | undefined>()

	const acoes: AcoesNoLugarDaGerente = {
		contato: (lead, proximo) => {
			setErroNaTela(undefined)
			void contato
				.executar(`contato:${lead.id}`, async () => {
					await chamarApi(`/leads/${lead.id}/contato`, { metodo: 'PATCH', corpo: { estado: proximo } })
					await recarregar()
				})
				.then(feito => {
					if (feito) avisar(`Contato de ${lead.cliente} registrado.`)
				})
		},
		liberar: lead => {
			setErroNaTela(undefined)
			setErroNoDialogo(undefined)
			setMotivo('')
			setLiberando(lead)
		},
		avancar: lead => {
			setDoForcar(lead)
			forcar.abrir('AVANCAR', { id: lead.id, de: lead.estado, avisados: lead.forcar?.avisados ?? [] })
		},
		voltar: lead => {
			setDoForcar(lead)
			forcar.abrir('VOLTAR', { id: lead.id, de: lead.estado, avisados: lead.forcar?.avisados ?? [] })
		},
		encerrar: lead => {
			setErroNaTela(undefined)
			setErroNoDialogo(undefined)
			setEncerrando(lead)
		},
	}

	async function confirmarLiberar() {
		const lead = liberando
		if (!lead || enviando || !motivo.trim()) return
		setEnviando(true)
		setErroNoDialogo(undefined)
		try {
			await confirmarLiberacao({
				liberar: () =>
					chamarApi(`/leads/${lead.id}/liberacao`, { metodo: 'POST', corpo: { motivo: motivo.trim() } }),
				reler: recarregar,
				fechar: () => {
					setLiberando(null)
				},
				errarNoDialogo: setErroNoDialogo,
				errarNaTela: setErroNaTela,
			})
		} finally {
			setEnviando(false)
		}
	}

	async function confirmarEncerrar() {
		const lead = encerrando
		if (!lead || enviando) return
		setEnviando(true)
		setErroNoDialogo(undefined)
		try {
			await chamarApi(`/leads/${lead.id}/encerramento`, { metodo: 'POST' })
			await recarregar()
			setEncerrando(null)
			avisar(`${lead.cliente} saiu da fila: sem possibilidade.`)
		} catch (falha) {
			if (!encerramentoFechaODialogo(falha)) return setErroNoDialogo(mensagemDoEncerramentoDoLead(falha))
			const relida = await recarregar().catch(() => false)
			setEncerrando(null)
			setErroNaTela(mensagemDoEncerramentoDoLead(falha, relida))
		} finally {
			setEnviando(false)
		}
	}

	const dialogos: ReactNode[] = [
		forcar.direcao && doForcar ? (
			<DialogoDeForcarEtapa
				key="forcar"
				entidade="lead"
				id={doForcar.id}
				subtitulo={`${doForcar.cliente} · no lugar do corretor`}
				direcao={forcar.direcao}
				de={forcar.contexto?.de ?? doForcar.estado}
				destinos={
					forcar.direcao === 'AVANCAR' ? (doForcar.forcar?.avancar ?? []) : (doForcar.forcar?.voltar ?? [])
				}
				avisados={forcar.contexto?.avisados ?? []}
				digitado={forcar.digitado}
				salvando={forcar.salvando}
				erro={forcar.erro}
				aoMudar={forcar.mudar}
				aoCancelar={forcar.fechar}
				aoSalvar={forcar.salvar}
			/>
		) : null,
		liberando ? (
			<DialogoDeMotivo
				key="liberar"
				icone={ShieldCheck}
				tom="navy"
				titulo="Liberar continuação"
				subtitulo={`${liberando.cliente} · no lugar do corretor`}
				texto="A jornada deste cliente está parada no app. Liberar permite que ele siga o cadastro. Fica registrado na auditoria com o seu nome, e o corretor é avisado."
				acao={{ rotulo: 'Liberar', icone: ShieldCheck }}
				motivo={motivo}
				enviando={enviando}
				erro={erroNoDialogo}
				aoMudarMotivo={texto => {
					setErroNoDialogo(undefined)
					setMotivo(texto)
				}}
				aoCancelar={() => {
					if (!enviando) setLiberando(null)
				}}
				aoConfirmar={() => void confirmarLiberar()}
				focoDeRetorno={focoDeRetorno}
			/>
		) : null,
		encerrando ? (
			<Dialogo
				key="encerrar"
				topo={251}
				icone={Ban}
				tom="danger"
				titulo="Sem possibilidade"
				subtitulo={`${encerrando.cliente} · no lugar do corretor`}
				primario={{
					rotulo: enviando ? 'Encerrando…' : 'Encerrar',
					icone: Ban,
					carregando: enviando,
					desabilitado: enviando,
					aoClicar: () => void confirmarEncerrar(),
				}}
				aoCancelar={() => setEncerrando(null)}
				bloqueado={enviando}
				erro={erroNoDialogo}
				focoDeRetorno={focoDeRetorno}
			>
				<p className="dwhub-dialogo-texto">
					O lead sai da fila como sem possibilidade. O corretor é avisado, e o lead pode ser reaberto depois.
				</p>
			</Dialogo>
		) : null,
	]

	return {
		itens: (lead: LeadNoLugarDaGerente) => itensDoLeadNoLugar(lead, acoes),
		dialogos,
		erro: contato.erro ?? erroNaTela ?? forcar.erroForaDoDialogo,
	}
}
