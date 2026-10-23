'use client'

import { useLeitura } from '@/lib/hub/api'
import { mascararCpf } from '@/lib/hub/cadastroDeCliente'
import { rotuloDaOrigem } from '@/lib/hub/cadastroDeLead'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { caminhoComFiltros, lerId, opcoesDaLeitura } from '@/lib/hub/filtrosNaUrl'
import { duracaoDesde, esperaDesde } from '@/lib/hub/formatar'
import { NOME as NOME_DA_PRE_APROVACAO } from '@/lib/hub/preAprovacao'
import { rotuloDaTriagem } from '@/lib/hub/triagem'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { ErroFlutuante } from '../../AvisoFlutuante'
import { EstadoDaTela } from '../../EstadoDaTela'
import { NOME_DO_DOCUMENTO } from '../../gerente/conectadas/documentos'
import { useDialogoDeTriagem } from '../../useDialogoDeTriagem'
import type { AcaoNaFila, SituacaoNaFila } from '../situacoes'
import { VisaoGeral } from '../VisaoGeral'
import { NAVBAR_DO_CORRESPONDENTE } from './navbar'

/** O que `GET /hub/correspondente/visao-geral` devolve (VisaoGeralCorrespondenteOutputSchema, na API). */
interface VisaoGeralLida {
	/** Opcional só enquanto a API de antes do deploy não manda (`opcoesDaLeitura`). */
	empreendimentos?: { id: string; nome: string }[]
	total: number
	indicadores: {
		/** `analisar`: a análise de crédito (task 65); a API de antes não manda. */
		esperamVoce: { analisar?: number; simular: number; enviar: number }
		emAnalise: { total: number; maisAntigoDesdeEm: Date | null }
		pendencias: { total: number; paradasHaMaisDe3Dias: number }
	}
	processos: {
		id: string
		cliente: string
		unidade: string
		protocolo: string | null
		paradoDesdeEm: Date
		situacao: SituacaoNaFila
		acao: AcaoNaFila
	}[]
	/** Task 106.5 (C-E17). Opcional só enquanto a API de antes do deploy não manda: sem a chave, sem painel. */
	preAnalises?: {
		clienteId: string
		cliente: string
		abertaEm: Date
		aguardando: number
		documentos: { id: string; tipo: string; situacao: 'AGUARDANDO_REVISAO' | 'APROVADO' | 'DEVOLVIDO' }[]
	}[]
}

/** O caminho da leitura da C01 sem filtro: o que a C03 relê antes de voltar para cá. */
export const CAMINHO_DA_VISAO_GERAL = '/hub/correspondente/visao-geral'

/** O que `GET /hub/correspondente/triagens` devolve (TriagensDoCorrespondenteOutputSchema, task 62). */
interface TriagensLidas {
	leads: {
		id: string
		nome: string
		cpf: string | null
		telefone: string | null
		origem: string | null
		delegadaEm: Date
		triagem: string | null
	}[]
}

/**
 * Task 62: os leads que o Gerente delegou para triar, numa leitura à parte e viva. A falha dela (a API de
 * antes da 0054 não tem a rota) não derruba a C01: vira a lista vazia, e o painel só não aparece — até a
 * releitura sozinha achar a rota (review da #187: como erro, ela não relia, e o painel sumia até o F5).
 */
export const LEITURA_DAS_TRIAGENS = {
	caminho: '/hub/correspondente/triagens',
	opcoes: { vazioNaFalha: { leads: [] } satisfies TriagensLidas },
} as const

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/**
 * O indicador "Esperam você": as simulações e os envios e, desde a task 65, as análises de crédito —
 * que só aparecem no detalhe quando há alguma, para o texto de sempre não mudar sem motivo.
 */
export function esperamVoce(e: VisaoGeralLida['indicadores']['esperamVoce']): {
	valor: number
	detalhe: string
} {
	const analisar = e.analisar ?? 0
	return {
		valor: analisar + e.simular + e.enviar,
		detalhe: [
			analisar ? plural(analisar, 'análise de crédito', 'análises de crédito') : null,
			plural(e.simular, 'simulação', 'simulações'),
			plural(e.enviar, 'envio', 'envios'),
		]
			.filter(Boolean)
			.join(', '),
	}
}
const DIA = 24 * 60 * 60 * 1000

/** "Bom dia" até meio-dia, "Boa tarde" até 18 h, "Boa noite" depois — no fuso de Fortaleza. */
function saudacao(nome: string, agora = new Date()): string {
	const hora = Number(
		new Intl.DateTimeFormat('pt-BR', {
			hour: 'numeric',
			hour12: false,
			timeZone: 'America/Fortaleza',
		}).format(agora),
	)
	const periodo = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite'
	return `${periodo}, ${nome.split(' ')[0]}`
}

/** Aonde a ação da linha leva: os formulários da C04/C05 ou o próprio processo (C02). */
function destino(id: string, acao: AcaoNaFila): string {
	const processo = `/dwhub/financiamentos/${id}`
	if (acao === 'CADASTRAR_SIMULACAO') return `${processo}/simulacao`
	if (acao === 'REGISTRAR_CONFORMIDADE') return `${processo}/retorno`
	return processo
}

/** C01 ligada à API. O empreendimento mora na URL (`?empreendimento=`, task 20) e vai à API. */
export function VisaoGeralCorrespondenteConectada({ iniciais, nome }: { iniciais: string; nome: string }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	const empreendimentoId = lerId(consulta, 'empreendimento')
	const leitura = useLeitura<VisaoGeralLida>(
		caminhoComFiltros(CAMINHO_DA_VISAO_GERAL, { empreendimentoId }),
		{ manterAoTrocar: true },
	)
	const triagens = useLeitura<TriagensLidas>(LEITURA_DAS_TRIAGENS.caminho, LEITURA_DAS_TRIAGENS.opcoes)
	const triar = useDialogoDeTriagem(triagens.recarregar)
	const navbar = {
		ativa: 'visao-geral' as const,
		iniciais,
		...NAVBAR_DO_CORRESPONDENTE,
	}
	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.C01}
				navbar={navbar}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	const { total, indicadores: i, processos } = leitura.dados
	const agora = new Date()
	const maisAntigo = i.emAnalise.maisAntigoDesdeEm
	const paraTriar = triagens.estado === 'pronta' ? triagens.dados.leads : []
	return (
		<>
			<VisaoGeral
				iniciais={iniciais}
				perfilHref={NAVBAR_DO_CORRESPONDENTE.perfilHref}
				perfilRotulo={NAVBAR_DO_CORRESPONDENTE.perfilRotulo}
				saudacao={saudacao(nome, agora)}
				empreendimentos={opcoesDaLeitura(leitura.dados.empreendimentos)}
				empreendimentoId={empreendimentoId}
				aoFiltrarEmpreendimento={id => trocar({ empreendimento: id })}
				total={total}
				esperamVoce={esperamVoce(i.esperamVoce)}
				emAnalise={{
					valor: i.emAnalise.total,
					detalhe: maisAntigo
						? `mais antigo: ${plural(Math.floor((agora.getTime() - maisAntigo.getTime()) / DIA), 'dia', 'dias')}`
						: 'nenhum em análise',
				}}
				pendencias={{
					valor: i.pendencias.total,
					detalhe: `${i.pendencias.paradasHaMaisDe3Dias} há mais de 3 dias`,
				}}
				processos={processos.map(p => ({
					id: p.id,
					cliente: p.cliente,
					unidade: p.unidade,
					protocolo: p.protocolo,
					paradoHa: duracaoDesde(p.paradoDesdeEm, agora),
					situacao: p.situacao,
					acao: p.acao,
					href: destino(p.id, p.acao),
					processoHref: `/dwhub/financiamentos/${p.id}`,
				}))}
				preAnalises={leitura.dados.preAnalises?.map(p => ({
					clienteId: p.clienteId,
					cliente: p.cliente,
					haQuanto: esperaDesde(p.abertaEm, agora),
					aguardando: p.aguardando,
					documentos: p.documentos
						.filter(d => d.situacao === 'AGUARDANDO_REVISAO')
						.map(d => ({
							id: d.id,
							nome: NOME_DA_PRE_APROVACAO[d.tipo] ?? NOME_DO_DOCUMENTO[d.tipo] ?? d.tipo,
							href: `/dwhub/documentos/${d.id}`,
						})),
				}))}
				triagens={paraTriar.map(t => ({
					id: t.id,
					nome: t.nome,
					cpf: t.cpf ? mascararCpf(t.cpf) : '—',
					whatsapp: t.telefone,
					origem: rotuloDaOrigem(t.origem) ?? '—',
					delegadoHa: duracaoDesde(t.delegadaEm, agora),
					triagemAnterior: rotuloDaTriagem(t.triagem),
				}))}
				aoTriar={id => {
					const lead = paraTriar.find(t => t.id === id)
					if (lead) triar.abrir(id, lead.nome, lead.cpf ? mascararCpf(lead.cpf) : undefined)
				}}
			/>
			{triar.dialogo}
			<ErroFlutuante texto={triar.erroNaTela} />
		</>
	)
}
