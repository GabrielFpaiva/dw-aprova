'use client'

import { useCallback, useRef, useState } from 'react'
import { type AnotacaoLida, comAnotacoes } from '@/lib/hub/anotacao'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import {
	type AvisoPendente,
	avisoDaVendaMantida,
	corpoDoManter,
	manterEsbarrouEmTelaVelha,
	textoDoAvisoPendente,
} from '@/lib/hub/desistencia'
import { mensagemDoErro } from '@/lib/hub/errosDaNegociacao'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { ACAO_DO_PASSO, type FinanceiroLido, proximoPasso } from '@/lib/hub/financeiro'
import { avisoDoCancelamento } from '@/lib/hub/followUp'
import { BLOQUEIO_DO_FORCAR, type DestinosDoForcar } from '@/lib/hub/forcarEtapa'
import { data, diaMes, dinheiro, iniciais as iniciaisDe, percentual } from '@/lib/hub/formatar'
import { imovelDoCliente } from '@/lib/hub/preferenciaDeAndar'
import { useForcarEtapa } from '@/lib/hub/useForcarEtapa'
import { useRegistrarFinanceiro } from '@/lib/hub/useRegistrarFinanceiro'
import { AvisoFlutuante, ErroFlutuante } from '../../AvisoFlutuante'
import { DialogoDeForcarEtapa } from '../../DialogoDeForcarEtapa'
import { DialogoDoFinanceiro } from '../../DialogoDoFinanceiro'
import { CancelarNegociacao, ManterVenda } from '../../DialogosDaNegociacao'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { SituacaoNegociacao } from '../../etapas'
import { Negociacao } from '../Negociacao'
import { NAVBAR_DO_GERENTE } from '../navbar'
import { type PassoDaJornada, TITULO_DO_PASSO } from './jornada'

/** O que `GET /hub/admin/negociacoes/:id` devolve (DetalheDaNegociacaoOutputSchema, na API). */
interface DetalheLido {
	negociacao: {
		id: string
		cliente: string
		unidade: string
		corretor: string
		/** Nulo sem unidade e sem o valor do empreendimento informado (task 93). */
		valor: string | null
		situacao: SituacaoNegociacao
		iniciadaEm: Date
	}
	jornada: {
		passo: PassoDaJornada
		estado: 'feito' | 'atual' | 'futuro'
		em: Date | null
		detalhe: string | null
	}[]
	/** Task 93: sem unidade, só o empreendimento e a preferência de andar; os campos da unidade ficam nulos. */
	unidade: {
		empreendimentoId: string
		empreendimento: string
		preferenciaAndar?: string | null
		bloco: string | null
		numero: string | null
		andar: number | null
		quartos: number | null
		metragem: string | null
		desdeEm: Date
	}
	/** As etapas personalizadas (task 67); a API de antes não manda o campo. O Gerente lê, não escreve. */
	anotacoes?: AnotacaoLida[]
	/** O pós-conformidade (task 68); null antes da conformidade, e a API de antes da task 69 não manda. */
	financeiro?: FinanceiroLido | null
	/** `REGISTRAR_FINANCEIRO` (task 69) quando o financeiro anda; a API de antes não manda. */
	acoes?: string[]
	/**
	 * A venda congelada no contrato (task 70): dinheiro e percentual em texto ("175000.00", "5.00").
	 * Nula antes do contrato; a API de antes não manda o campo.
	 */
	venda?: {
		vgv: string
		contratoAssinadoEm: Date
		comissaoPercentual: string | null
		comissao: string | null
	} | null
	/** O aviso de desistência ainda não tratado (task 35); nulo sem ele, e a API de antes não manda o campo. */
	avisoDeDesistencia?: AvisoPendente | null
	/** A etapa crua, para o "Avançar para…" (21/12). */
	etapa?: string
	/**
	 * O processo da Caixa, para o "Ver processo da Caixa" (21/12); nulo sem processo. A `inconformidade` é a correção
	 * aberta com o corretor, que a gerente marca "Corrigido" daqui (segunda revisão da #441).
	 */
	financiamento?: { processoId: string; inconformidade?: { retornoId: string } | null } | null
	/** Os destinos do forçar que a API aceita (21/12); a API de antes não manda. */
	forcar?: DestinosDoForcar
}

/** O painel "Venda" da A06: o VGV, a data do contrato e a comissão, como a API gravou. */
export function dadosDaVenda(venda: NonNullable<DetalheLido['venda']>): { rotulo: string; valor: string }[] {
	return [
		{ rotulo: 'VGV', valor: dinheiro(venda.vgv) },
		{ rotulo: 'Contrato assinado em', valor: data(venda.contratoAssinadoEm) },
		{
			rotulo: 'Comissão',
			valor:
				venda.comissao !== null && venda.comissaoPercentual !== null
					? `${dinheiro(venda.comissao)} · ${percentual(venda.comissaoPercentual)} do VGV`
					: 'Sem percentual definido na assinatura',
		},
	]
}

/**
 * A06 ligada à API, na visão do Gerente (D06): só leitura. "Cancelar negociação" é dele só em
 * `CONTRATO_ASSINADO` (decisão 7a), pela mesma rota do corretor. O registro da próxima etapa do
 * financeiro (task 69) também é dele, quando a API o oferece.
 */
export function NegociacaoConectada({ id, iniciais }: { id: string; iniciais: string }) {
	const leitura = useLeitura<DetalheLido>(`/hub/admin/negociacoes/${id}`)
	const [cancelando, setCancelando] = useState(false)
	/** Task 35: o diálogo do "Manter venda", com o combinado (o motivo é outro estado: um diálogo por vez). */
	/**
	 * O aviso sobre o qual o diálogo abriu (review da #250): é ele que vai no "Manter venda", e não o da
	 * leitura na hora do clique, que a releitura por trás pode ter trocado sem o Gerente ler.
	 */
	const [mantendo, setMantendo] = useState<AvisoPendente | null>(null)
	const [combinado, setCombinado] = useState('')
	/** O "Corrigido" da gerente no lugar do corretor (segunda revisão da #441), com o anel enquanto a API trabalha. */
	const [corrigindo, setCorrigindo] = useState(false)
	/** O `enviando` só chega na próxima renderização: o segundo clique no mesmo instante passava (review da #250). */
	const mantendoEmVoo = useRef(false)
	const [motivo, setMotivo] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erroDoDialogo, setErroDoDialogo] = useState<string | undefined>()
	/** A marca "desistiu pela parcela" (task 71) e o que a tela diz depois do cancelamento. */
	const [pelaParcela, setPelaParcela] = useState(false)
	const [depois, setDepois] = useState<{ tom: 'ok' | 'falha'; texto: string; chave: number } | null>(null)
	const semAviso = useCallback(() => setDepois(atual => (atual?.tom === 'ok' ? null : atual)), [])
	const registro = useRegistrarFinanceiro(leitura.recarregar)
	/** O "Avançar para…" e o "Voltar para…" da gerente (pedido da Jhulyenne, 21/12). */
	const forcar = useForcarEtapa('negociacao', id, leitura.recarregarComResultado, texto =>
		setDepois({ tom: 'ok', texto, chave: Date.now() }),
	)
	const { limparAviso } = registro
	/** O aviso verde é um só na tela (um `role="status"`): o do registro ou o do cancelamento. */
	const semAvisoNenhum = useCallback(() => {
		limparAviso()
		semAviso()
	}, [limparAviso, semAviso])
	const navbar = { ...NAVBAR_DO_GERENTE, ativa: 'clientes' as const, iniciais }
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.A06}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { negociacao: n, jornada, unidade: u } = leitura.dados
	const financeiro = leitura.dados.financeiro ?? null
	const passo =
		financeiro && (leitura.dados.acoes?.includes('REGISTRAR_FINANCEIRO') ?? false)
			? proximoPasso(financeiro.etapa)
			: null
	const subtitulo = `${n.cliente} · ${n.unidade}`
	const destinos = leitura.dados.forcar ?? { avancar: [], voltar: [] }
	/** Um diálogo e um aviso por vez, como no cancelar. */
	const abrirForcar = (direcao: 'AVANCAR' | 'VOLTAR') => () => {
		registro.fechar()
		registro.limparAviso()
		setCancelando(false)
		setMantendo(null)
		setDepois(null)
		// a etapa que a tela mostra vai no corpo: a API recusa se ela já for outra (revisão da #441)
		if (leitura.dados.etapa)
			forcar.abrir(direcao, {
				de: leitura.dados.etapa,
				pedemEnvio: destinos.pedemEnvio ?? [],
				avisados: destinos.avisados ?? [],
			})
	}

	/**
	 * Task 35: mantém a venda depois do aviso; fecha com a A06 relida, já sem o aviso e sem o botão. Leva o
	 * aviso que a tela mostra (review da #250): se o corretor avisou de novo, a API recusa, e a A06 relê e
	 * fecha com o aviso novo à vista.
	 */
	async function manter(aviso: AvisoPendente) {
		if (mantendoEmVoo.current) return
		mantendoEmVoo.current = true
		setEnviando(true)
		setErroDoDialogo(undefined)
		try {
			await chamarApi<unknown>(`/negociacoes/${id}/manter-venda`, {
				metodo: 'POST',
				corpo: corpoDoManter(combinado, aviso),
			})
			await leitura.recarregar()
			setMantendo(null)
			setDepois({ tom: 'ok', texto: avisoDaVendaMantida, chave: Date.now() })
		} catch (e) {
			if (manterEsbarrouEmTelaVelha(e)) {
				await leitura.recarregar()
				setMantendo(null)
				setDepois({ tom: 'falha', texto: mensagemDoErro(e), chave: Date.now() })
			} else setErroDoDialogo(mensagemDoErro(e))
		} finally {
			mantendoEmVoo.current = false
			setEnviando(false)
		}
	}

	/**
	 * O "Corrigido" no lugar do corretor (segunda revisão da #441): a rota dele, que aceita a gerente. Com a correção
	 * fechada, o contrato volta ao "Avançar para…" na releitura. A recusa fica fora de diálogo, no erro da tela.
	 */
	async function marcarCorrigido(processoId: string, retornoId: string) {
		if (corrigindo) return
		registro.fechar()
		registro.limparAviso()
		setDepois(null)
		setCorrigindo(true)
		try {
			await chamarApi<unknown>(`/processos-caixa/${processoId}/retornos/${retornoId}/resolucao`, {
				metodo: 'PATCH',
				corpo: {},
			})
			await leitura.recarregar()
			// o erro do avançar recusado pela correção sai junto (terceira revisão da #441). O texto não promete a etapa
			// livre: com outra correção aberta, a tela relida ainda mostra o bloqueio
			forcar.limparErroForaDoDialogo()
			setDepois({
				tom: 'ok',
				texto: 'Correção marcada como feita.',
				chave: Date.now(),
			})
		} catch (e) {
			void leitura.recarregar()
			setDepois({ tom: 'falha', texto: mensagemDoErro(e), chave: Date.now() })
		} finally {
			setCorrigindo(false)
		}
	}

	async function cancelar() {
		setEnviando(true)
		setErroDoDialogo(undefined)
		try {
			const resposta = await chamarApi<unknown>(`/negociacoes/${id}/cancelamento`, {
				metodo: 'POST',
				// o campo só vai marcado: a API de antes descarta, e o `avisoDoCancelamento` conta
				corpo: pelaParcela
					? { motivo: motivo.trim(), desistenciaPelaParcela: true }
					: { motivo: motivo.trim() },
			})
			// fecha com a negociação já relida, cancelada
			await leitura.recarregar()
			setCancelando(false)
			const aviso = avisoDoCancelamento(pelaParcela, resposta)
			setDepois(aviso ? { ...aviso, chave: Date.now() } : null)
		} catch (e) {
			setErroDoDialogo(mensagemDoErro(e))
		} finally {
			setEnviando(false)
		}
	}

	return (
		<Negociacao
			iniciaisUsuario={iniciais}
			negociacao={{
				titulo: `Negociação · ${n.cliente}`,
				iniciais: iniciaisDe(n.cliente),
				dados: `${n.unidade}  ·  ${n.valor ? dinheiro(n.valor) : 'Valor a informar'}  ·  iniciada em ${diaMes(n.iniciadaEm)} por ${n.corretor}`,
				situacao: n.situacao,
			}}
			etapas={comAnotacoes(
				jornada.map(p => ({
					passo: {
						titulo: TITULO_DO_PASSO[p.passo],
						detalhe: [p.em ? diaMes(p.em) : null, p.detalhe].filter(Boolean).join(' · ') || '—',
						estado: p.estado,
					},
					em: p.em,
				})),
				leitura.dados.anotacoes,
			)}
			unidade={{
				href: `/dwhub/imoveis/${u.empreendimentoId}`,
				semUnidade: !u.bloco,
				dados: [
					{ rotulo: 'Empreendimento', valor: u.empreendimento },
					...(u.bloco && u.numero
						? [
								{ rotulo: 'Unidade', valor: `${u.bloco} · ${u.numero} · ${u.andar}º andar` },
								{ rotulo: 'Metragem', valor: `${Number(u.metragem)} m² · ${u.quartos} quartos` },
							]
						: [{ rotulo: 'Preferência de andar', valor: imovelDoCliente(u) }]),
					{
						// encerrada, a unidade já não está bloqueada por esta negociação; sem unidade (task 93),
						// nada fica bloqueado
						rotulo:
							!u.bloco || n.situacao === 'CANCELADA' || n.situacao === 'ENTREGUE'
								? 'Negociação desde'
								: 'Bloqueada desde',
						valor: data(u.desdeEm),
					},
				],
			}}
			venda={leitura.dados.venda ? dadosDaVenda(leitura.dados.venda) : undefined}
			correcaoAberta={(() => {
				const fin = leitura.dados.financiamento
				const correcao = fin?.inconformidade
				if (!fin || !correcao || destinos.bloqueio !== 'CORRECAO_EM_ABERTO') return undefined
				return {
					texto: BLOQUEIO_DO_FORCAR.CORRECAO_EM_ABERTO,
					aoMarcarCorrigido: () => void marcarCorrigido(fin.processoId, correcao.retornoId),
					marcando: corrigindo,
				}
			})()}
			aoAvancarPara={destinos.avancar.length > 0 ? abrirForcar('AVANCAR') : undefined}
			aoVoltarPara={destinos.voltar.length > 0 ? abrirForcar('VOLTAR') : undefined}
			processoHref={
				leitura.dados.financiamento
					? `/dwhub/financiamentos/${leitura.dados.financiamento.processoId}`
					: undefined
			}
			podeCancelar={n.situacao === 'CONTRATO_ASSINADO'}
			avisoDeDesistencia={textoDoAvisoPendente(leitura.dados.avisoDeDesistencia)}
			podeManter={n.situacao === 'CONTRATO_ASSINADO' && Boolean(leitura.dados.avisoDeDesistencia)}
			aoManter={() => {
				// um diálogo e um aviso por vez, como no cancelar
				registro.fechar()
				registro.limparAviso()
				setCancelando(false)
				setCombinado('')
				setDepois(null)
				setErroDoDialogo(undefined)
				setMantendo(leitura.dados.avisoDeDesistencia ?? null)
			}}
			aoCancelar={() => {
				// um aviso por vez no mesmo lugar (review do merge da #191): o do financeiro sai com o cancelamento
				registro.fechar()
				registro.limparAviso()
				setMotivo('')
				setPelaParcela(false)
				setDepois(null)
				setErroDoDialogo(undefined)
				setMantendo(null)
				setCancelando(true)
			}}
			financeiro={
				financeiro
					? {
							lido: financeiro,
							acao: passo
								? {
										rotulo: ACAO_DO_PASSO[passo],
										aoClicar: () => {
											setCancelando(false)
											// um aviso por vez no mesmo lugar: o do cancelamento sai com o registro
											setDepois(null)
											registro.abrir({ negociacaoId: id, passo, subtitulo })
										},
									}
								: undefined,
						}
					: null
			}
			// uma lista, e não um fragmento: o `AnimatePresence` acompanha cada diálogo pela chave
			sobreposicao={[
				// some com o aviso: a releitura que tirou o "Manter venda" (outro Gerente manteve, cancelou) o fecha
				mantendo && leitura.dados.avisoDeDesistencia ? (
					<ManterVenda
						key="manter"
						subtitulo={subtitulo}
						motivo={combinado}
						enviando={enviando}
						erro={erroDoDialogo}
						aoMudarMotivo={setCombinado}
						aoVoltar={() => setMantendo(null)}
						aoConfirmar={() => manter(mantendo)}
					/>
				) : null,
				cancelando ? (
					<CancelarNegociacao
						key="cancelar"
						subtitulo={subtitulo}
						motivo={motivo}
						enviando={enviando}
						erro={erroDoDialogo}
						pelaParcela={pelaParcela}
						aoMarcarPelaParcela={setPelaParcela}
						aoMudarMotivo={setMotivo}
						aoVoltar={() => setCancelando(false)}
						aoConfirmar={cancelar}
					/>
				) : null,
				forcar.direcao && leitura.dados.etapa ? (
					<DialogoDeForcarEtapa
						key="forcar"
						entidade="negociacao"
						id={id}
						subtitulo={subtitulo}
						direcao={forcar.direcao}
						de={forcar.contexto?.de ?? leitura.dados.etapa}
						destinos={forcar.direcao === 'AVANCAR' ? destinos.avancar : destinos.voltar}
						pedemEnvio={forcar.contexto?.pedemEnvio}
						avisados={forcar.contexto?.avisados ?? []}
						digitado={forcar.digitado}
						salvando={forcar.salvando}
						erro={forcar.erro}
						aoMudar={forcar.mudar}
						aoCancelar={forcar.fechar}
						aoSalvar={forcar.salvar}
					/>
				) : null,
				// some com a ação: a releitura que tirou o registro (etapa andou, negociação cancelada) o fecha
				registro.aberto && registro.aberto.passo === passo ? (
					<DialogoDoFinanceiro
						key="financeiro"
						passo={registro.aberto.passo}
						subtitulo={subtitulo}
						digitado={registro.digitado}
						salvando={registro.salvando}
						erroNoCampo={registro.erroNoCampo}
						erro={registro.erro}
						aoMudar={registro.mudar}
						aoCancelar={registro.fechar}
						aoSalvar={registro.salvar}
					/>
				) : null,
			]}
			avisos={
				<>
					{/*
					 * Um `AvisoFlutuante` só, para o registro do financeiro e para o que a tela diz depois do
					 * cancelamento (task 71): cada um monta a região `role="status"` mesmo vazio, e dois deixariam
					 * a tela com dois "status". Um aviso por vez já vale (`aoCancelar`, `aoClicar`).
					 */}
					<AvisoFlutuante
						texto={registro.aviso ?? (depois?.tom === 'ok' ? depois.texto : null)}
						chave={registro.aviso ? undefined : depois?.chave}
						aoSumir={semAvisoNenhum}
					/>
					<ErroFlutuante texto={registro.erroForaDoDialogo} />
					<ErroFlutuante texto={depois?.tom === 'falha' ? depois.texto : null} />
					<ErroFlutuante texto={forcar.erroForaDoDialogo} />
				</>
			}
		/>
	)
}
