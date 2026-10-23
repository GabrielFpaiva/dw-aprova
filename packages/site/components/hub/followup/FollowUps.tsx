import { AlarmClock, CalendarClock, PhoneCall } from 'lucide-react'
import Link from 'next/link'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { LinkDeAcao } from '../LinkDeAcao'
import type { NavbarProps } from '../Navbar'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'

export interface FollowUpNaLista {
	id: string
	cliente: string
	/** A A04/B16 do cliente; nula quando quem lê não o abre (o corretor de origem, fora da carteira). */
	href: string | null
	whatsapp: string | null
	motivo: { rotulo: string; tom: TomSelo }
	/** A condição do crédito condicionado, no `title` do motivo. */
	condicao: string | null
	/** "30/10/2026" */
	proximoContato: string
	situacao: { rotulo: string; tom: TomSelo }
	contatos: number
	/** Só na visão do Gerente: o corretor do follow-up, ou "Gerente" quando nenhum está ativo. */
	corretor?: string
}

export interface FollowUpsProps {
	navbar: NavbarProps
	/** O Gerente vê a coluna do corretor; o corretor, só os dele. */
	doGerente: boolean
	contagem: { total: number; hoje: number; atrasados: number }
	followUps: FollowUpNaLista[]
	/** Com a ação, a coluna oferece "Registrar contato". */
	aoRegistrar?: (id: string) => void
}

/**
 * Follow-up mensal (task 71, decisão 13): os clientes que não seguiram — crédito recusado ou
 * condicionado, desistência pela parcela — e quando falar com cada um de novo. O atrasado primeiro. O
 * pen não desenha esta tela; ela segue a A02 (lista com indicadores). O item da fila do dia (B01) e o
 * e-mail do aviso trazem até aqui.
 */
export function FollowUps(props: FollowUpsProps) {
	const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
	return (
		<TelaHub navbar={props.navbar}>
			<Cabecalho
				titulo="Follow-up mensal"
				subtitulo="Quem não seguiu no crédito ou desistiu pela parcela: o contato volta a cada 30 dias"
			/>
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="PARA HOJE"
					icone={PhoneCall}
					valor={String(props.contagem.hoje)}
					detalhe="Contatos marcados para hoje"
				/>
				<Indicador
					rotulo="ATRASADOS"
					icone={AlarmClock}
					valor={String(props.contagem.atrasados)}
					detalhe="Passaram do dia sem contato registrado"
				/>
				<Indicador
					rotulo="EM ACOMPANHAMENTO"
					icone={CalendarClock}
					valor={String(props.contagem.total)}
					detalhe={plural(props.contagem.total, 'cliente no follow-up', 'clientes no follow-up')}
				/>
			</div>
			<Painel
				titulo="Clientes em follow-up"
				subtitulo={
					props.followUps.length < props.contagem.total
						? `Os ${props.followUps.length} mais próximos de ${props.contagem.total}, o atrasado primeiro`
						: 'O atrasado primeiro, depois o de hoje e os agendados'
				}
			>
				<Tabela
					vazio="Nenhum cliente em follow-up agora."
					colunas={[
						{ rotulo: 'CLIENTE', destaque: true },
						{ rotulo: 'CONTATO', largura: 150 },
						{ rotulo: 'MOTIVO', largura: 190 },
						...(props.doGerente ? [{ rotulo: 'CORRETOR', largura: 150 }] : []),
						{ rotulo: 'PRÓXIMO CONTATO', largura: 190 },
						{ rotulo: 'CONTATOS', largura: 90, alinhar: 'right' as const },
						{ rotulo: '', largura: 150, alinhar: 'right' as const, acoes: true },
					]}
					linhas={props.followUps.map(f => ({
						id: f.id,
						href: f.href ?? undefined,
						celulas: [
							f.href ? (
								<Link key="cliente" className="dwhub-celula-link" href={f.href}>
									{f.cliente}
								</Link>
							) : (
								f.cliente
							),
							<BotaoWhatsApp key="contato" telefone={f.whatsapp} forma="link" de={f.cliente} />,
							<span key="motivo" title={f.condicao ?? undefined}>
								<Selo tom={f.motivo.tom}>{f.motivo.rotulo}</Selo>
							</span>,
							...(props.doGerente ? [f.corretor ?? '—'] : []),
							<span key="proximo" className="dwhub-lead-com-origem">
								<span>{f.proximoContato}</span>
								<Selo tom={f.situacao.tom}>{f.situacao.rotulo}</Selo>
							</span>,
							String(f.contatos),
							props.aoRegistrar ? (
								<LinkDeAcao key="acao" aoClicar={() => props.aoRegistrar?.(f.id)}>
									Registrar contato
								</LinkDeAcao>
							) : (
								''
							),
						],
					}))}
				/>
			</Painel>
		</TelaHub>
	)
}
