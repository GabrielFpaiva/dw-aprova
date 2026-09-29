import { BriefcaseBusiness, Landmark, Mail, UserPlus, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { pendente } from '@/lib/hub/pendencias'
import { Abas } from '../Abas'
import { Avatar } from '../Avatar'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { LinkDeAcao } from '../LinkDeAcao'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_DONO } from './navbar'

export type AbaEquipe = 'TODOS' | 'CORRETORES' | 'CORRESPONDENTES' | 'ADMINISTRADORES' | 'DESATIVADOS'

const ABAS: { id: AbaEquipe; rotulo: string }[] = [
	{ id: 'TODOS', rotulo: 'Todos' },
	{ id: 'CORRETORES', rotulo: 'Corretores' },
	{ id: 'CORRESPONDENTES', rotulo: 'Correspondentes' },
	{ id: 'ADMINISTRADORES', rotulo: 'Donos' },
	{ id: 'DESATIVADOS', rotulo: 'Desativados' },
]

export interface PessoaDaEquipe {
	id: string
	nome: string
	iniciais: string
	email: string
	/** "Corretora", "Administrador de imóveis" */
	perfil: string
	/** "32 clientes", "23 processos"; null vira travessão. */
	carga: string | null
	ultimoAcesso: string | null
	situacao: { rotulo: string; tom: TomSelo }
	/** As ações que a API libera para esta pessoa, na ordem em que aparecem. */
	acoes: { id: string; rotulo: string; perigosa?: boolean }[]
}

export interface EquipeProps {
	iniciais: string
	filtroPerfil: string
	corretores: { valor: number; detalhe: string }
	correspondentes: { valor: number; detalhe: string }
	convites: { valor: number; detalhe: string }
	contagem: Record<AbaEquipe, number>
	abaAtiva: AbaEquipe
	pessoas: PessoaDaEquipe[]
	aoTrocarAba?: (aba: AbaEquipe) => void
	aoAgir?: (pessoaId: string, acaoId: string) => void
	/** A ação em andamento (`"<pessoa>:<acao>"`): o link dela gira. */
	ocupada?: string | null
	/**
	 * O "Convidar usuário" da navbar, que abre o diálogo de convite. Opcional só para as stories:
	 * sem ele o botão continua com a cara do pen, sem ação.
	 */
	aoConvidar?: () => void
	/**
	 * A mesma tela vista pelo Dono (D03, Hznv4): o menu dele com Equipe em destaque, e a aba dos
	 * administradores, que a API já conta como `DONO`, com o nome dele.
	 */
	doDono?: boolean
	/** O diálogo de desativar e o aviso de erro, por cima da tela. */
	sobreposicao?: ReactNode
}

/** A11 · Admin — equipe (JK41B); D03 · Dono (Hznv4). */
export function Equipe(props: EquipeProps) {
	return (
		// O pen do admin destaca "Visão geral" nesta tela, que não é item do menu dele — achado contra
		// o pen, espelhado até o desenho decidir. No menu do Dono, Equipe é item.
		<TelaHub
			navbar={{
				...(props.doDono ? NAVBAR_DO_DONO : {}),
				ativa: props.doDono ? 'equipe' : 'visao-geral',
				iniciais: props.iniciais,
				temNotificacao: true,
				acao: { rotulo: 'Convidar usuário', icone: UserPlus, aoClicar: props.aoConvidar ?? (() => {}) },
			}}
		>
			<Cabecalho
				titulo="Equipe"
				subtitulo={`${props.contagem.TODOS} pessoas · correspondente entra só quando o imóvel vai para negociação`}
			>
				<Seletor icone={Users} rotulo={props.filtroPerfil} aoClicar={pendente('filtros-das-listas')} />
			</Cabecalho>
			<div className="dwhub-indicadores">
				<Indicador
					rotulo="CORRETORES ATIVOS"
					icone={BriefcaseBusiness}
					valor={String(props.corretores.valor)}
					detalhe={props.corretores.detalhe}
				/>
				<Indicador
					rotulo="CORRESPONDENTES ATIVOS"
					icone={Landmark}
					valor={String(props.correspondentes.valor)}
					detalhe={props.correspondentes.detalhe}
				/>
				<Indicador
					rotulo="CONVITES PENDENTES"
					icone={Mail}
					valor={String(props.convites.valor)}
					detalhe={props.convites.detalhe}
				/>
			</div>
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaEquipe)}
				abas={ABAS.map(aba => ({
					...aba,
					rotulo: props.doDono && aba.id === 'ADMINISTRADORES' ? 'Donos' : aba.rotulo,
					contagem: props.contagem[aba.id],
				}))}
			>
				<Busca placeholder="Buscar pessoa" largura={300} />
			</Abas>
			<Painel
				titulo="Pessoas"
				subtitulo="Perfil, carga atual e situação do acesso"
				// o mesmo diálogo do "Convidar usuário" da navbar (D03.3); era uma âncora `#convidar` solta
				acao={{ rotulo: 'Convidar pessoa', aoClicar: props.aoConvidar }}
			>
				<Tabela
					respiro={10}
					colunas={[
						{ rotulo: 'PESSOA' },
						{ rotulo: 'PERFIL', largura: 200 },
						{ rotulo: 'CARTEIRA / CARGA', largura: 170, alinhar: 'right' },
						{ rotulo: 'ÚLTIMO ACESSO', largura: 140, alinhar: 'right' },
						{ rotulo: 'SITUAÇÃO', largura: 175 },
						{ rotulo: 'AÇÕES', largura: 190 },
					]}
					linhas={props.pessoas.map(p => ({
						id: p.id,
						celulas: [
							<span key="pessoa" className="dwhub-celula-pessoa">
								<Avatar iniciais={p.iniciais} tamanho={34} />
								<span>
									<strong>{p.nome}</strong>
									{p.email}
								</span>
							</span>,
							p.perfil,
							p.carga ?? '—',
							p.ultimoAcesso ?? '—',
							<Selo key="situacao" tom={p.situacao.tom}>
								{p.situacao.rotulo}
							</Selo>,
							<span key="acoes" className="dwhub-acoes-linha">
								{p.acoes.map(acao => (
									<LinkDeAcao
										key={acao.id}
										tom={acao.perigosa ? 'danger' : undefined}
										carregando={props.ocupada === `${p.id}:${acao.id}`}
										aoClicar={() => props.aoAgir?.(p.id, acao.id)}
									>
										{acao.rotulo}
									</LinkDeAcao>
								))}
							</span>,
						],
					}))}
				/>
			</Painel>
			{props.sobreposicao}
		</TelaHub>
	)
}
