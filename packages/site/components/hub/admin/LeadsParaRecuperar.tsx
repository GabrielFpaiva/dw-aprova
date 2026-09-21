import { PhoneCall, UserPlus, UserRoundCheck, UserRoundX, Users } from 'lucide-react'
import { Abas } from '../Abas'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'

/** Os estados de `EstadoLead` (packages/api/src/lead/enums) que a fila mostra. */
export type EstadoLeadFila = 'NOVO' | 'CONTATO_PENDENTE' | 'CONTATO_REALIZADO' | 'EM_AVALIACAO' | 'RECUPERADO'

const ESTADO: Record<EstadoLeadFila, { rotulo: string; tom: TomSelo }> = {
	NOVO: { rotulo: 'Novo', tom: 'info' },
	CONTATO_PENDENTE: { rotulo: 'Contato pendente', tom: 'danger' },
	CONTATO_REALIZADO: { rotulo: 'Contato realizado', tom: 'warn' },
	EM_AVALIACAO: { rotulo: 'Em avaliação', tom: 'warn' },
	RECUPERADO: { rotulo: 'Recuperado', tom: 'green' },
}

export interface LeadNaFila {
	id: string
	nome: string
	/** Já mascarado: "•••.318.•••-••" */
	cpf: string
	motivo: string
	corretor: string
	/** "2 d" */
	espera: string
	estado: EstadoLeadFila
}

export interface LeadsParaRecuperarProps {
	iniciais: string
	filtroCorretor: string
	bloqueados: { valor: number; detalhe: string }
	contatoPendente: { valor: number; detalhe: string }
	recuperadosNoMes: { valor: number; detalhe: string }
	contagem: Record<'TODOS' | EstadoLeadFila, number>
	abaAtiva: 'TODOS' | EstadoLeadFila
	leads: LeadNaFila[]
	aoTrocarAba?: (aba: 'TODOS' | EstadoLeadFila) => void
}

/** A02 · Admin — leads para recuperar (lQNyh). */
export function LeadsParaRecuperar(props: LeadsParaRecuperarProps) {
	const { contagem } = props
	return (
		<TelaHub
			navbar={{
				ativa: 'leads',
				iniciais: props.iniciais,
				temNotificacao: true,
				acao: { rotulo: 'Novo lead', icone: UserPlus },
			}}
		>
			<Cabecalho
				titulo="Leads para recuperar"
				subtitulo="Quem foi bloqueado na simulação e ainda pode virar cliente"
			>
				<Seletor icone={Users} rotulo={props.filtroCorretor} />
			</Cabecalho>
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="LEADS BLOQUEADOS"
					icone={UserRoundX}
					valor={String(props.bloqueados.valor)}
					detalhe={props.bloqueados.detalhe}
				/>
				<Indicador
					rotulo="CONTATO PENDENTE"
					icone={PhoneCall}
					valor={String(props.contatoPendente.valor)}
					detalhe={props.contatoPendente.detalhe}
				/>
				<Indicador
					rotulo="RECUPERADOS NO MÊS"
					icone={UserRoundCheck}
					valor={String(props.recuperadosNoMes.valor)}
					detalhe={props.recuperadosNoMes.detalhe}
				/>
			</div>
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as 'TODOS' | EstadoLeadFila)}
				abas={[
					{ id: 'TODOS', rotulo: 'Todos', contagem: contagem.TODOS },
					...(Object.keys(ESTADO) as EstadoLeadFila[]).map(estado => ({
						id: estado,
						rotulo: ESTADO[estado].rotulo,
						contagem: contagem[estado],
					})),
				]}
			>
				<Busca placeholder="Buscar por nome ou CPF" largura={300} />
			</Abas>
			<Painel titulo="Fila de leads" subtitulo="Ordenada pelo tempo desde o bloqueio">
				<Tabela
					colunas={[
						{ rotulo: 'LEAD', destaque: true },
						{ rotulo: 'CPF', largura: 150 },
						{ rotulo: 'MOTIVO DO BLOQUEIO', largura: 230 },
						{ rotulo: 'CORRETOR', largura: 150 },
						{ rotulo: 'ESPERA', largura: 90, alinhar: 'right' },
						{ rotulo: 'STATUS', largura: 170 },
					]}
					linhas={props.leads.map(lead => ({
						id: lead.id,
						celulas: [
							lead.nome,
							lead.cpf,
							lead.motivo,
							lead.corretor,
							lead.espera,
							<Selo key="estado" tom={ESTADO[lead.estado].tom}>
								{ESTADO[lead.estado].rotulo}
							</Selo>,
						],
					}))}
				/>
			</Painel>
		</TelaHub>
	)
}
