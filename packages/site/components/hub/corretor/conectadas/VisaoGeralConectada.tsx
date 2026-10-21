'use client'

import { useLeitura } from '@/lib/hub/api'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { chavesDaFila } from '@/lib/hub/filaDoCorretor'
import { caminhoComFiltros, lerFiltro } from '@/lib/hub/filtrosNaUrl'
import { diaRelativo, esperaDesde, iniciais as iniciaisDe } from '@/lib/hub/formatar'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { EstadoDaTela } from '../../EstadoDaTela'
import type { TomSelo } from '../../Selo'
import { PERIODOS_DA_B01, VisaoGeralCorretor } from '../VisaoGeral'
import { usePreAprovacoesParaRevisar } from './FilaDePreAprovacoesConectada'
import { acaoNovoLead, NAVBAR_DO_CORRETOR } from './navbar'
import { useNovoLead } from './useNovoLead'

type TipoDaFila =
	| 'LEAD_SEM_CONTATO'
	| 'INTERESSE_NOVO'
	| 'UNIDADE_ESCOLHIDA'
	| 'DOCUMENTO_DEVOLVIDO'
	| 'DOCUMENTO_PEDIDO'
	| 'VISITA_AMANHA'
	| 'VISITA_A_CONFIRMAR'
	| 'CLIENTE_NOVO'
	| 'FOLLOW_UP'

/** O que `GET /hub/corretor/visao-geral` devolve (VisaoGeralCorretorOutputSchema, na API). */
interface VisaoGeralLida {
	/** `novosNoPeriodo` falta só na API de antes do deploy. */
	clientes: { total: number; novosNoPeriodo?: number }
	negociacoes: { ativas: number; aguardandoCaixa: number }
	precisaDeVoce: { total: number; vencendoHoje: number }
	fila: {
		tipo: TipoDaFila
		clienteId: string
		cliente: string
		detalhe: string
		desdeEm: Date
		href: string
	}[]
}

/** O selo de cada motivo, nos tons que o pen dá a eles na B01. */
const SELO: Record<TipoDaFila, { tom: TomSelo; rotulo: string }> = {
	LEAD_SEM_CONTATO: { tom: 'danger', rotulo: 'Contato pendente' },
	INTERESSE_NOVO: { tom: 'warn', rotulo: 'Interesse novo' },
	UNIDADE_ESCOLHIDA: { tom: 'green', rotulo: 'Pode avançar' },
	DOCUMENTO_DEVOLVIDO: { tom: 'danger', rotulo: 'Corrigir documento' },
	/** O pedido de documento fora da lista (task 89): fora do pen, no tom do interesse novo. */
	DOCUMENTO_PEDIDO: { tom: 'warn', rotulo: 'Documento pedido' },
	VISITA_AMANHA: { tom: 'info', rotulo: 'Visita agendada' },
	VISITA_A_CONFIRMAR: { tom: 'warn', rotulo: 'Confirmar visita' },
	CLIENTE_NOVO: { tom: 'info', rotulo: 'Cliente novo' },
	/** O follow-up mensal que venceu (task 71): fora do pen, no tom do contato pendente. */
	FOLLOW_UP: { tom: 'warn', rotulo: 'Follow-up' },
}

/**
 * O selo do item; um tipo que o site ainda não conhece (a API subiu com um novo antes da Vercel) é um
 * selo neutro, em vez de derrubar a B01 inteira no `undefined.tom`.
 */
export function seloDaFila(tipo: string): { tom: TomSelo; rotulo: string } {
	return SELO[tipo as TipoDaFila] ?? { tom: 'neutro', rotulo: 'Pendência' }
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** "Bom dia" até meio-dia, "Boa tarde" até 18 h, "Boa noite" depois — no fuso de Fortaleza. */
function saudacao(nome: string, agora: Date): string {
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

/**
 * B01 ligada à API. O período mora na URL (`?periodo=7`, task 20); sem ele, os 30 dias que a API
 * assume, e o caminho da leitura fica sem parâmetro.
 */
export function VisaoGeralCorretorConectada({ iniciais, nome }: { iniciais: string; nome: string }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	const periodo = lerFiltro(consulta, 'periodo', PERIODOS_DA_B01) ?? '30'
	const leitura = useLeitura<VisaoGeralLida>(
		caminhoComFiltros('/hub/corretor/visao-geral', { dias: periodo === '30' ? null : periodo }),
		{ manterAoTrocar: true },
	)
	const novoLead = useNovoLead(leitura.recarregar)
	const preAprovacoes = usePreAprovacoesParaRevisar()
	const navbar = {
		ativa: 'visao-geral' as const,
		iniciais,
		...NAVBAR_DO_CORRETOR,
		acao: acaoNovoLead(novoLead.abrir),
	}
	if (leitura.estado !== 'pronta')
		return (
			<>
				<EstadoDaTela
					forma={ESQUELETO_DA_TELA.B01}
					navbar={navbar}
					erro={leitura.estado === 'erro' ? leitura.erro : undefined}
				/>
				{novoLead.dialogo}
			</>
		)

	const { clientes, negociacoes, precisaDeVoce, fila } = leitura.dados
	const agora = new Date()
	const chaves = chavesDaFila(fila)
	return (
		<>
			<VisaoGeralCorretor
				iniciais={iniciais}
				aoNovoLead={novoLead.abrir}
				saudacao={saudacao(nome, agora)}
				periodo={periodo}
				preAprovacoes={preAprovacoes}
				aoTrocarPeriodo={novo => trocar({ periodo: novo === '30' ? null : novo })}
				clientes={{
					valor: clientes.total,
					detalhe: `${plural(clientes.novosNoPeriodo ?? 0, 'entrou', 'entraram')} nos últimos ${periodo} dias`,
				}}
				negociacoes={{
					valor: negociacoes.ativas,
					detalhe: `${negociacoes.aguardandoCaixa} em financiamento`,
				}}
				precisaDeVoce={{
					valor: precisaDeVoce.total,
					detalhe: `${precisaDeVoce.vencendoHoje} vencendo o prazo hoje`,
				}}
				fila={fila.map((item, i) => ({
					id: chaves[i] as string,
					iniciais: iniciaisDe(item.cliente),
					cliente: item.cliente,
					detalhe: item.detalhe,
					// A visita ainda vai acontecer: o pen escreve o dia, não o tempo de espera.
					quando:
						item.tipo === 'VISITA_AMANHA'
							? diaRelativo(item.desdeEm, agora)
							: esperaDesde(item.desdeEm, agora),
					selo: seloDaFila(item.tipo),
					href: item.href,
				}))}
			/>
			{novoLead.dialogo}
		</>
	)
}
