import { CalendarDays, CircleDollarSign, HandCoins, Target } from 'lucide-react'
import type { ReactNode } from 'react'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { LinkDeAcao } from '../LinkDeAcao'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_GERENTE } from './navbar'

/** Uma linha do painel, com o texto já formatado. */
export interface CorretorNoDesempenho {
	id: string
	nome: string
	/** Desativado: aparece só no mês em que vendeu ou tinha meta, e não recebe meta nova. */
	ativo: boolean
	/**
	 * Só o corretor recebe meta (`PUT /metas` recusa os outros papéis). A Gerente que vendeu (task 118)
	 * aparece com a venda, sem ação. Ausente, como na API de antes: recebe.
	 */
	recebeMeta?: boolean
	/** "3 de 4 · 75%" ou "2 · sem meta". */
	progresso: string
	metaBatida: boolean
	/**
	 * Tem meta neste mês. O desativado com meta (a de um mês aberto, definida antes da saída) não
	 * recebe meta nova, mas pode perdê-la: senão ela segue na meta da equipe sem saída na tela.
	 */
	temMeta: boolean
	/** "R$ 535.000,50" */
	vgv: string
	/** "R$ 17.525,03", com "· 1 sem percentual" quando alguma venda não teve comissão. */
	comissao: string
}

export interface DesempenhoProps {
	iniciais: string
	/** `AAAA-MM` e o rótulo dele ("setembro de 2026"). */
	mes: { id: string; rotulo: string }
	meses: { id: string; rotulo: string }[]
	vendas: { valor: string; detalhe: string }
	vgv: { valor: string; detalhe: string }
	comissao: { valor: string; detalhe: string }
	corretores: CorretorNoDesempenho[]
	/** O mês que já acabou não muda de meta: a ação some das linhas. */
	podeDefinirMeta: boolean
	aoTrocarMes?: (mes: string) => void
	aoDefinirMeta?: (corretorId: string) => void
	/** O diálogo da meta, por cima da tela. */
	sobreposicao?: ReactNode
}

/**
 * Metas e desempenho dos corretores (task 73, decisão 12 da supertask de 29/09): a meta do mês, as
 * vendas (contrato assinado no mês), o VGV e a comissão gravados no contrato (task 70). Só do Gerente,
 * pelo menu do avatar, como o Financeiro. Sem nó no pen: a tela é montada com as peças do catálogo.
 */
export function Desempenho(props: DesempenhoProps) {
	return (
		<TelaHub navbar={{ ...NAVBAR_DO_GERENTE, iniciais: props.iniciais }}>
			<Cabecalho
				titulo="Metas e desempenho"
				subtitulo="Vendas são negociações com contrato assinado no mês; a cancelada depois não conta"
			>
				<Seletor
					icone={CalendarDays}
					nome="Escolher o mês"
					rotulo={props.mes.rotulo}
					opcoes={props.meses}
					aoEscolher={id => props.aoTrocarMes?.(id)}
				/>
			</Cabecalho>
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="VENDAS NO MÊS"
					icone={Target}
					valor={props.vendas.valor}
					detalhe={props.vendas.detalhe}
				/>
				<Indicador
					rotulo="VGV NO MÊS"
					icone={CircleDollarSign}
					valor={props.vgv.valor}
					detalhe={props.vgv.detalhe}
				/>
				<Indicador
					rotulo="COMISSÃO NO MÊS"
					icone={HandCoins}
					valor={props.comissao.valor}
					detalhe={props.comissao.detalhe}
				/>
			</div>
			<Painel titulo="Corretores" subtitulo={`Meta, vendas, VGV e comissão de ${props.mes.rotulo}`}>
				<Tabela
					respiro={10}
					vazio="Nenhum corretor ativo, e ninguém vendeu neste mês."
					colunas={[
						{ rotulo: 'CORRETOR', destaque: true },
						{ rotulo: 'VENDAS / META', largura: 180, alinhar: 'right' },
						{ rotulo: 'VGV', largura: 170, alinhar: 'right' },
						{ rotulo: 'COMISSÃO', largura: 210, alinhar: 'right' },
						{ rotulo: 'AÇÕES', largura: 150, acoes: true },
					]}
					linhas={props.corretores.map(c => ({
						id: c.id,
						celulas: [
							<span key="nome">
								{c.nome}
								{c.ativo ? null : (
									<>
										{' '}
										<Selo tom="neutro">Desativado</Selo>
									</>
								)}
							</span>,
							c.metaBatida ? (
								<Selo key="progresso" tom="green">
									{c.progresso}
								</Selo>
							) : (
								c.progresso
							),
							c.vgv,
							c.comissao,
							!props.podeDefinirMeta || c.recebeMeta === false || (!c.ativo && !c.temMeta) ? (
								'—'
							) : (
								<LinkDeAcao key="meta" aoClicar={() => props.aoDefinirMeta?.(c.id)}>
									{c.ativo ? 'Definir meta' : 'Tirar a meta'}
								</LinkDeAcao>
							),
						],
					}))}
				/>
			</Painel>
			{props.sobreposicao}
		</TelaHub>
	)
}
