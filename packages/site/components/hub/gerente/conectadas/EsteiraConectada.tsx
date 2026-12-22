'use client'

import { useLeitura } from '@/lib/hub/api'
import { mesDoInstante, mesesDoSeletor, rotuloDoMes } from '@/lib/hub/desempenho'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import {
	abrirMais,
	COLUNAS_DA_ESTEIRA,
	COLUNAS_FECHADAS,
	caminhoDaEsteira,
	cartaoNaTela,
	type EsteiraLida,
	type FiltrosDaEsteira,
	lerFiltrosDaEsteira,
	noMesDaColuna,
} from '@/lib/hub/esteira'
import { type MudancaDeFiltros, opcoesDaLeitura } from '@/lib/hub/filtrosNaUrl'
import { ORIGENS_DA_FILA } from '@/lib/hub/leadsDoGerente'
import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { Cabecalho } from '../../Cabecalho'
import { useNovoLead } from '../../corretor/conectadas/useNovoLead'
import { EstadoDaTela } from '../../EstadoDaTela'
import { EsmaeceAoRecarregar } from '../../TelaHub'
import { AbasDeLeads } from '../AbasDeLeads'
import { Esteira, type EsteiraProps } from '../Esteira'
import { acaoNovoLead, NAVBAR_DO_GERENTE } from '../navbar'

/** A leitura, já escrita. O mês e os filtros à vista são os da URL, mesmo com o quadro anterior ainda na tela. */
export function esteiraNaTela(lida: EsteiraLida, filtros: FiltrosDaEsteira, agora: Date) {
	const corrente = mesDoInstante(agora)
	const mes = filtros.mes ?? corrente
	return {
		mes: { id: mes, rotulo: rotuloDoMes(mes) },
		// a API recusa mês no futuro, que o seletor de Desempenho oferece para a meta
		meses: mesesDoSeletor(corrente).filter(m => m.id <= corrente),
		filtros: {
			corretor: { escolhido: filtros.corretor, opcoes: opcoesDaLeitura(lida.corretores) },
			canal: { escolhido: filtros.canal, opcoes: ORIGENS_DA_FILA },
		},
		contratosNoMes: lida.contratosNoMes,
		meta: lida.meta,
		parados: lida.parados,
		colunas: Object.fromEntries(
			COLUNAS_DA_ESTEIRA.map(c => {
				const { agora: pessoas, noMes, cartoes } = lida.colunas[c]
				return [
					c,
					{
						agora: pessoas,
						noMes: noMesDaColuna(c, noMes),
						cartoes: cartoes.map(cartao => cartaoNaTela(cartao, agora)),
					},
				]
			}),
		) as EsteiraProps['colunas'],
	} satisfies Partial<EsteiraProps>
}

/**
 * A esteira de leads (task 130.1) ligada à API. O mês, os filtros e as colunas abertas moram na URL: a releitura de
 * 30 s pede o mesmo caminho, e o que a Gerente abriu continua aberto.
 */
export function EsteiraConectada({ iniciais }: { iniciais: string }) {
	const { consulta, trocar } = useFiltrosNaUrl()
	const agora = new Date()
	const filtros = lerFiltrosDaEsteira(consulta, agora)
	const leitura = useLeitura<EsteiraLida>(caminhoDaEsteira(filtros), { manterAoTrocar: true })
	const novoLead = useNovoLead(leitura.recarregar, true)
	const trocarQuadro = (mudancas: MudancaDeFiltros) => trocar({ ...COLUNAS_FECHADAS, ...mudancas })

	if (leitura.estado !== 'pronta')
		return (
			<EstadoDaTela
				forma={ESQUELETO_DA_TELA.ESTEIRA}
				navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'leads', iniciais, acao: acaoNovoLead(novoLead.abrir) }}
				cabecalho={
					<Cabecalho titulo="Leads">
						<AbasDeLeads ativa="esteira" />
					</Cabecalho>
				}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)

	return (
		<EsmaeceAoRecarregar recarregando={leitura.recarregando}>
			<Esteira
				{...esteiraNaTela(leitura.dados, filtros, agora)}
				iniciais={iniciais}
				aoAbrirMais={coluna => trocar(abrirMais(coluna, filtros))}
				aoTrocarMes={mes => trocarQuadro({ mes: mes === mesDoInstante(agora) ? null : mes })}
				aoTrocarFiltros={trocarQuadro}
				aoLimparFiltros={() => trocarQuadro({ corretor: null, canal: null })}
				aoNovoLead={novoLead.abrir}
				sobreposicao={novoLead.dialogo}
			/>
		</EsmaeceAoRecarregar>
	)
}
