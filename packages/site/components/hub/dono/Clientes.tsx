import { Users } from 'lucide-react'
import Link from 'next/link'
import { pendente } from '@/lib/hub/pendencias'
import { Abas } from '../Abas'
import { Busca } from '../Busca'
import { Cabecalho } from '../Cabecalho'
import { ETAPA_CLIENTE, type EtapaCliente } from '../etapas'
import type { NavbarProps } from '../Navbar'
import { Painel } from '../Painel'
import { Seletor } from '../Seletor'
import { Selo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'

export type AbaClientes = 'TODOS' | 'EM_NEGOCIACAO' | 'FINANCIAMENTO' | 'CONTRATO_ASSINADO' | 'SEM_NEGOCIACAO'

const ABAS: { id: AbaClientes; rotulo: string }[] = [
	{ id: 'TODOS', rotulo: 'Todos' },
	{ id: 'EM_NEGOCIACAO', rotulo: 'Em negociação' },
	{ id: 'FINANCIAMENTO', rotulo: 'Financiamento' },
	{ id: 'CONTRATO_ASSINADO', rotulo: 'Contrato assinado' },
	{ id: 'SEM_NEGOCIACAO', rotulo: 'Sem negociação' },
]

export interface ClienteNaCarteira {
	id: string
	nome: string
	/** Para onde o nome leva (o detalhe, A04); sem ele o nome é só texto, como na story. */
	href?: string
	/** Já mascarado. */
	cpf: string
	/** "Reserva do Vale · T2 · 704"; null vira travessão. */
	unidade: string | null
	corretor: string
	correspondente: string | null
	/** "há 2 h" */
	atualizado: string
	etapa: EtapaCliente
}

export interface ClientesProps {
	iniciais: string
	filtroCorretor: string
	/** "carteira de todos os corretores" para o administrador. */
	escopo?: string
	contagem: Record<AbaClientes, number>
	abaAtiva: AbaClientes
	clientes: ClienteNaCarteira[]
	/**
	 * O que a navbar muda quando quem abre não é o administrador: o correspondente vê a mesma
	 * tela, recortada nos processos dele, com o menu reduzido (C01–C07).
	 */
	navbarDoPapel?: Partial<Pick<NavbarProps, 'areas' | 'perfilHref' | 'perfilRotulo' | 'acao'>>
	aoTrocarAba?: (aba: AbaClientes) => void
}

/** A03 · Admin — clientes (pfG6f). */
export function Clientes(props: ClientesProps) {
	return (
		<TelaHub
			navbar={{
				ativa: 'clientes',
				iniciais: props.iniciais,
				temNotificacao: true,
				...props.navbarDoPapel,
			}}
		>
			<Cabecalho
				titulo="Clientes"
				subtitulo={`${props.contagem.TODOS} clientes · ${props.escopo ?? 'carteira de todos os corretores'}`}
			>
				<Seletor icone={Users} rotulo={props.filtroCorretor} aoClicar={pendente('filtros-das-listas')} />
			</Cabecalho>
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaClientes)}
				abas={ABAS.map(aba => ({ ...aba, contagem: props.contagem[aba.id] }))}
			>
				<Busca placeholder="Buscar por nome ou CPF" largura={300} />
			</Abas>
			<Painel titulo="Carteira" subtitulo="Etapa comercial mais recente de cada cliente">
				<Tabela
					respiro={12}
					vazio={
						props.abaAtiva === 'TODOS' ? 'Nenhum cliente na carteira ainda.' : 'Nenhum cliente nesta etapa.'
					}
					colunas={[
						{ rotulo: 'CLIENTE', destaque: true },
						{ rotulo: 'CPF', largura: 140 },
						{ rotulo: 'UNIDADE', largura: 210 },
						{ rotulo: 'CORRETOR', largura: 140 },
						{ rotulo: 'CORRESPONDENTE', largura: 160 },
						{ rotulo: 'ATUALIZADO', largura: 110, alinhar: 'right' },
						// 220: cabe "Aguardando assinatura" (#93), mais longo que o pen.
						{ rotulo: 'ETAPA', largura: 220 },
					]}
					linhas={props.clientes.map(cliente => ({
						id: cliente.id,
						href: cliente.href,
						celulas: [
							cliente.href ? (
								<Link key="nome" className="dwhub-celula-link" href={cliente.href}>
									{cliente.nome}
								</Link>
							) : (
								cliente.nome
							),
							cliente.cpf,
							cliente.unidade ?? '—',
							cliente.corretor,
							cliente.correspondente ?? '—',
							cliente.atualizado,
							<Selo key="etapa" tom={ETAPA_CLIENTE[cliente.etapa].tom}>
								{ETAPA_CLIENTE[cliente.etapa].rotulo}
							</Selo>,
						],
					}))}
				/>
			</Painel>
		</TelaHub>
	)
}
