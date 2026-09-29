'use client'

import { Landmark } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { chamarApi } from '@/lib/hub/api'
import { data, dataDigitada, diaMes, dinheiro, iniciais as iniciaisDe } from '@/lib/hub/formatar'
import { useAcao } from '@/lib/hub/useAcao'
import { NOME_DO_DOCUMENTO } from '../../dono/conectadas/documentos'
import { EstadoDaTela } from '../../EstadoDaTela'
import { ETAPA_BANCARIA, rotuloNoCabecalho } from '../../etapas'
import { type AbaDoProcesso, Processo } from '../Processo'
import { NAVBAR_DO_CORRESPONDENTE } from './navbar'
import { type ProcessoLido, resumoDaSimulacao, useProcessoDoCorrespondente } from './processo'

const TITULO_DA_ETAPA: Record<ProcessoLido['etapas'][number]['etapa'], string> = {
	DOCUMENTOS_RECEBIDOS: 'Documentos recebidos',
	SIMULACAO: 'Simulação',
	AGUARDANDO_ASSINATURA: 'Aguardando assinatura',
	DOCUMENTACAO_ENVIADA: 'Documentação enviada',
	EM_ANALISE: 'Em análise',
	CONFORME: 'Conformidade',
}

const ABAS: AbaDoProcesso[] = ['ETAPAS', 'DOCUMENTOS', 'SIMULACOES', 'RETORNOS', 'HISTORICO']
const DIA = 24 * 60 * 60 * 1000
const dias = (desde: Date, agora: Date) => Math.max(0, Math.floor((agora.getTime() - desde.getTime()) / DIA))
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** O complemento de cada etapa alcançada, sem a data — a data vem da trilha, na frente. */
function complementos(
	l: ProcessoLido,
	agora: Date,
): Partial<Record<ProcessoLido['etapas'][number]['etapa'], string>> {
	const { documentos, simulacao, envio, analise } = l.complemento
	const semRetorno = analise.ultimoRetornoEm ?? analise.desdeEm
	return {
		DOCUMENTOS_RECEBIDOS: `${plural(documentos.quantidade, 'arquivo anexado', 'arquivos anexados')}${documentos.ultimoAnexadoPor ? ` por ${documentos.ultimoAnexadoPor}` : ''}`,
		SIMULACAO: simulacao ? `parcela estimada de ${dinheiro(simulacao.parcelaEstimada)}` : undefined,
		DOCUMENTACAO_ENVIADA: envio.protocolo ? `protocolo ${envio.protocolo}` : undefined,
		EM_ANALISE:
			analise.desdeEm && semRetorno
				? `desde ${diaMes(analise.desdeEm)} · sem resposta há ${plural(dias(semRetorno, agora), 'dia', 'dias')}`
				: undefined,
	}
}

function detalheDoRetorno(r: ProcessoLido['retornos'][number]): string {
	const rotulo = r.tipo === 'CONFORMIDADE' ? 'Em conformidade' : 'Não está em conformidade'
	if (r.resolvidoEm) return `${rotulo} · ${diaMes(r.recebidoEm)} · corrigida em ${diaMes(r.resolvidoEm)}`
	if (r.abrePendencia) return `${rotulo} · ${diaMes(r.recebidoEm)} · com o corretor`
	return `${rotulo} · ${diaMes(r.recebidoEm)}`
}

/**
 * C02 ligada à API. "Registrar envio externo" não tem formulário no pen (lacuna 8 da spec): pede
 * protocolo e data com `prompt`, como a recusa da A06. "Avançar etapa" é a única transição manual
 * que a API aceita (enviado → em análise).
 */
export function ProcessoCorrespondenteConectada({ id, iniciais }: { id: string; iniciais: string }) {
	const leitura = useProcessoDoCorrespondente(id)
	// Pelo router, e não por `window.location`: vindo da C04 sem recarregar, a tela nova renderiza
	// antes de o endereço mudar, e `window.location.search` ainda seria o da C04.
	const pedida = useSearchParams().get('aba') as AbaDoProcesso | null
	const [aba, setAba] = useState<AbaDoProcesso>(() => (pedida && ABAS.includes(pedida) ? pedida : 'ETAPAS'))
	const [erro, setErro] = useState<string | null>(null)
	/** Avançar e reenviar mexem na etapa: um duplo clique avançava duas (varredura de 28/09). */
	const andamento = useAcao(() => 'Não foi possível registrar. Recarregue a página e tente de novo.')
	const base = `/dwhub/financiamentos/${id}`
	const navbar = {
		ativa: 'financiamentos' as const,
		iniciais,
		...NAVBAR_DO_CORRESPONDENTE,
		acao: { rotulo: 'Registrar conformidade', icone: Landmark },
	}
	if (leitura.estado !== 'pronta')
		return <EstadoDaTela navbar={navbar} erro={leitura.estado === 'erro' ? leitura.erro : undefined} />

	const l = leitura.dados
	const agora = new Date()
	const complemento = complementos(l, agora)
	const etapa = rotuloNoCabecalho(l.processo.etapa, ETAPA_BANCARIA[l.processo.etapa])

	async function agir(qual: 'REGISTRAR_ENVIO' | 'AVANCAR_ETAPA' | 'REENVIAR') {
		if (andamento.ocupada) return
		setErro(null)
		if (qual === 'AVANCAR_ETAPA' || qual === 'REENVIAR') {
			await andamento.executar(qual, async () => {
				await chamarApi(`/processos-caixa/${id}/etapa`, { metodo: 'PATCH', corpo: {} })
				await leitura.recarregar()
			})
			return
		}
		// os dados do envio vêm antes: o anel só gira enquanto a API trabalha
		const protocolo = window.prompt('Protocolo que o banco deu ao envio')?.trim()
		if (!protocolo) return
		const quando = window.prompt('Data do envio (dd/mm/aaaa)', data(new Date()))?.trim()
		const enviadoEm = quando ? dataDigitada(quando) : null
		if (!enviadoEm) return setErro('Data do envio inválida. Use dd/mm/aaaa.')
		await andamento.executar(qual, async () => {
			await chamarApi(`/processos-caixa/${id}/envio`, { metodo: 'POST', corpo: { protocolo, enviadoEm } })
			await leitura.recarregar()
		})
	}

	return (
		<>
			<Processo
				iniciaisUsuario={iniciais}
				perfilHref={NAVBAR_DO_CORRESPONDENTE.perfilHref}
				perfilRotulo={NAVBAR_DO_CORRESPONDENTE.perfilRotulo}
				processo={{
					titulo: [l.processo.cliente, l.processo.protocolo].filter(Boolean).join(' · '),
					iniciais: iniciaisDe(l.processo.cliente),
					situacao: {
						rotulo: `${etapa.rotulo} há ${plural(dias(l.processo.naEtapaDesdeEm, agora), 'dia', 'dias')}`,
						tom: etapa.tom,
					},
					dados: `${l.processo.unidade}  ·  corretora ${l.processo.corretor}  ·  contato com o cliente é sempre por ela`,
				}}
				acoes={l.acoes}
				contagem={l.contagem}
				abaAtiva={aba}
				aoTrocarAba={setAba}
				etapas={l.etapas.map(e => ({
					titulo: TITULO_DA_ETAPA[e.etapa],
					detalhe:
						[e.em ? diaMes(e.em) : null, e.estado === 'futuro' ? null : complemento[e.etapa]]
							.filter(Boolean)
							.join(' · ') || '—',
					estado: e.estado,
				}))}
				retornos={l.retornos.map(r => ({
					id: r.id,
					tipo: r.tipo,
					titulo: r.descricao,
					detalhe: detalheDoRetorno(r),
				}))}
				documentos={l.documentos.map(d => ({
					id: d.id,
					nome: NOME_DO_DOCUMENTO[d.tipo] ?? d.tipo,
					situacao: d.situacao,
					href: `/dwhub/documentos/${d.id}`,
				}))}
				simulacoes={l.simulacoes.map(s => ({
					id: s.id,
					data: data(s.registradaEm),
					detalhe: resumoDaSimulacao(s),
					vigente: s.vigente,
				}))}
				hrefs={{
					retorno: `${base}/retorno`,
					simulacao: `${base}/simulacao`,
					pendencia: `${base}/retorno?tipo=INCONFORMIDADE&corretor=1`,
				}}
				aoAgir={agir}
				ocupada={andamento.ocupada as 'REGISTRAR_ENVIO' | 'AVANCAR_ETAPA' | 'REENVIAR' | null}
			/>
			{(erro ?? andamento.erro) ? (
				<p className="dwhub-erro dwhub-erro-flutuante" role="alert">
					{erro ?? andamento.erro}
				</p>
			) : null}
		</>
	)
}
