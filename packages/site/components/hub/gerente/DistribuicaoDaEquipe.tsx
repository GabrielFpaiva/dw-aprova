'use client'

import { useState } from 'react'
import {
	ateQuando,
	equipeFiltrada,
	type OpcaoDaPausa,
	type PessoaNaDistribuicao,
	pausado,
	type RegrasDaDistribuicao,
	regrasEmTexto,
	SITUACAO_NA_EQUIPE,
	type SituacaoNaDistribuicao,
	tempoDeAceite,
} from '@/lib/hub/distribuicao'
import { Abas } from '../Abas'
import { Botao } from '../Botao'
import { Busca } from '../Busca'
import { LinkDeAcao } from '../LinkDeAcao'
import { Painel } from '../Painel'
import { Selo } from '../Selo'
import { Tabela } from '../Tabela'

const TODAS = 'TODAS'

const ORDEM_DAS_SITUACOES: SituacaoNaDistribuicao[] = [
	'RECEBENDO',
	'PAUSADO_POR_ELE',
	'PAUSADO_PELA_GERENTE',
	'PAUSADO_SOZINHO',
	'FORA_DO_HORARIO',
]

export interface DistribuicaoDaEquipeProps {
	equipe: PessoaNaDistribuicao[]
	regras: RegrasDaDistribuicao
	agora: Date
	/** A ação em andamento (`<id>:<opção>`, ou `lote:<opção>`): o link dela gira e os outros esperam. */
	ocupada?: string | null
	/** Pausar ou voltar um ou vários corretores. Resolve `true` quando salvou: a seleção do lote acaba. */
	aoAgir: (ids: string[], opcao: OpcaoDaPausa) => Promise<boolean> | void
}

/**
 * A distribuição automática vista pela gerente (plano de 21/12): quem está recebendo, quem pausou e quem saiu sozinho,
 * com os leads de hoje e o tempo de aceite; pausar e voltar por linha ou em lote; e as regras em vigor, só para ver.
 *
 * Componente solto de propósito: o lugar dele é a aba "Corretores" da 130.4, que ainda não existe, e por enquanto ele
 * mora na Equipe (`Equipe.distribuicao`). Sem desenho no pen: Painel, Abas, Busca, Tabela e Selo do Hub, e a régua de
 * fidelidade fica para quando o desenho existir.
 */
export function DistribuicaoDaEquipe({
	equipe,
	regras,
	agora,
	ocupada = null,
	aoAgir,
}: DistribuicaoDaEquipeProps) {
	const [busca, setBusca] = useState('')
	const [situacao, setSituacao] = useState<SituacaoNaDistribuicao | null>(null)
	const [marcados, setMarcados] = useState<Set<string>>(new Set())
	const visiveis = equipeFiltrada(equipe, busca, situacao)
	// só o marcado que ainda está à vista vai no lote
	const doLote = visiveis.filter(p => marcados.has(p.id))
	const paraPausar = doLote.filter(p => !pausado(p.situacao))
	const paraVoltar = doLote.filter(p => pausado(p.situacao))

	function marcar(id: string) {
		setMarcados(atual => {
			const novo = new Set(atual)
			if (novo.has(id)) novo.delete(id)
			else novo.add(id)
			return novo
		})
	}

	async function emLote(pessoas: PessoaNaDistribuicao[], opcao: OpcaoDaPausa) {
		if (pessoas.length === 0 || ocupada) return
		if (
			(await aoAgir(
				pessoas.map(p => p.id),
				opcao,
			)) === true
		)
			setMarcados(new Set())
	}

	const contagem = (s: SituacaoNaDistribuicao) => equipe.filter(p => p.situacao === s).length
	const abas = [
		{ id: TODAS, rotulo: 'Todos', contagem: equipe.length },
		...ORDEM_DAS_SITUACOES.filter(s => s === 'RECEBENDO' || contagem(s) > 0 || s === situacao).map(s => ({
			id: s,
			rotulo: SITUACAO_NA_EQUIPE[s].rotulo,
			contagem: contagem(s),
		})),
	]

	return (
		<Painel
			titulo="Distribuição automática"
			subtitulo="Os leads novos vão em rodízio a quem está recebendo. Pause quem não pode atender agora."
		>
			<div className="dwhub-distribuicao-equipe" data-slot="distribuicao-da-equipe">
				<Abas
					ativa={situacao ?? TODAS}
					aoTrocar={id => setSituacao(id === TODAS ? null : (id as SituacaoNaDistribuicao))}
					abas={abas}
					gap={16}
				>
					<Busca placeholder="Buscar corretor" largura={250} valor={busca} aoMudar={setBusca} />
				</Abas>
				{doLote.length > 0 ? (
					<div className="dwhub-filtros" data-slot="acoes-em-lote">
						<span className="dwhub-distribuicao-marcados">
							{doLote.length === 1 ? '1 marcado' : `${doLote.length} marcados`}
						</span>
						<Botao
							variante="secundario"
							desabilitado={paraPausar.length === 0}
							carregando={ocupada === 'lote:ATE_AMANHA'}
							aoClicar={() => emLote(paraPausar, 'ATE_AMANHA')}
						>
							{`Pausar até amanhã (${paraPausar.length})`}
						</Botao>
						<Botao
							variante="secundario"
							desabilitado={paraVoltar.length === 0}
							carregando={ocupada === 'lote:VOLTAR'}
							aoClicar={() => emLote(paraVoltar, 'VOLTAR')}
						>
							{`Voltar a receber (${paraVoltar.length})`}
						</Botao>
						<Botao variante="secundario" aoClicar={() => setMarcados(new Set())}>
							Limpar
						</Botao>
					</div>
				) : null}
				<Tabela
					respiro={10}
					vazio={
						busca.trim() || situacao ? 'Nenhum corretor com esse filtro.' : 'Nenhum corretor ativo ainda.'
					}
					colunas={[
						{ rotulo: '', largura: 40, selecao: true },
						{ rotulo: 'CORRETOR', destaque: true },
						{ rotulo: 'SITUAÇÃO', largura: 220 },
						{ rotulo: 'LEADS HOJE', largura: 110, alinhar: 'right' },
						{ rotulo: 'TEMPO DE ACEITE', largura: 150, alinhar: 'right' },
						{ rotulo: 'AÇÃO', largura: 140, acoes: true },
					]}
					linhas={visiveis.map(p => {
						const opcao: OpcaoDaPausa = pausado(p.situacao) ? 'VOLTAR' : 'ATE_AMANHA'
						const apoio = [
							p.pausadaAte && pausado(p.situacao) ? ateQuando(new Date(p.pausadaAte), agora) : null,
							p.aguardandoAceite ? 'com lead para aceitar' : null,
						].filter(Boolean)
						return {
							id: p.id,
							celulas: [
								<input
									key="marcar"
									type="checkbox"
									data-slot="marcar-corretor"
									aria-label={`Marcar ${p.nome}`}
									checked={marcados.has(p.id)}
									onChange={() => marcar(p.id)}
								/>,
								p.nome,
								<span key="situacao" className="dwhub-celula-em-duas-linhas">
									<span>
										<Selo tom={SITUACAO_NA_EQUIPE[p.situacao].tom}>
											{SITUACAO_NA_EQUIPE[p.situacao].rotulo}
										</Selo>
									</span>
									{apoio.length > 0 ? <span data-slot="segunda-linha">{apoio.join(' · ')}</span> : null}
								</span>,
								String(p.leadsHoje),
								tempoDeAceite(p.tempoDeAceiteSegundos),
								<LinkDeAcao
									key="acao"
									carregando={ocupada === `${p.id}:${opcao}`}
									desabilitado={!!ocupada && ocupada !== `${p.id}:${opcao}`}
									aoClicar={() => {
										if (!ocupada) void aoAgir([p.id], opcao)
									}}
								>
									{opcao === 'VOLTAR' ? 'Voltar a receber' : 'Pausar'}
								</LinkDeAcao>,
							],
						}
					})}
				/>
				<section className="dwhub-distribuicao-regras" aria-label="Regras da distribuição">
					<h3>Regras em vigor</h3>
					<dl>
						{regrasEmTexto(regras).map(r => (
							<div key={r.rotulo}>
								<dt>{r.rotulo}</dt>
								<dd>{r.valor}</dd>
							</div>
						))}
					</dl>
					<p>Para mudar uma regra, fale com a equipe técnica.</p>
				</section>
			</div>
		</Painel>
	)
}
