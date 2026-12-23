import { BriefcaseBusiness, Landmark, Mail, Plus, UserPlus } from 'lucide-react'
import type { ReactNode } from 'react'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import { Abas } from '../Abas'
import { Avatar } from '../Avatar'
import { BarraDeFiltros } from '../BarraDeFiltros'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Cabecalho } from '../Cabecalho'
import { Indicador } from '../Indicador'
import { LinkDeAcao } from '../LinkDeAcao'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { Tabela } from '../Tabela'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_GERENTE } from './navbar'

export type AbaEquipe =
	| 'TODOS'
	| 'CORRETORES'
	| 'CORRESPONDENTES'
	| 'ADMINISTRADORES'
	| 'FINANCEIRO'
	| 'DESATIVADOS'

/**
 * A contagem que a API manda. `FINANCEIRO` é opcional: a API de antes não o conta (e responde 400 a
 * `?aba=FINANCEIRO`), e sem a chave a aba não aparece.
 */
export type ContagemDaEquipe = Record<Exclude<AbaEquipe, 'FINANCEIRO'>, number> & { FINANCEIRO?: number }

const ABAS: { id: AbaEquipe; rotulo: string }[] = [
	{ id: 'TODOS', rotulo: 'Todos' },
	{ id: 'CORRETORES', rotulo: 'Corretores' },
	{ id: 'CORRESPONDENTES', rotulo: 'Correspondentes' },
	{ id: 'ADMINISTRADORES', rotulo: 'Gerentes' },
	{ id: 'FINANCEIRO', rotulo: 'Financeiro' },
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
	/**
	 * Há quanto tempo a pessoa fez algo no Hub: o último evento da auditoria de que ela é autora. Não é
	 * o último login, e a coluna dizia "último acesso" (decisões da supertask de 29/09, item 8).
	 */
	ultimaAtividade: string | null
	situacao: { rotulo: string; tom: TomSelo }
	/**
	 * Task 92: o WhatsApp da pessoa, só dígitos; `null` sem número (e no convite pendente). Ausente (a API de
	 * antes), a coluna CONTATO nem aparece, e a A11 fica como no pen.
	 */
	whatsapp?: string | null
	/** As ações que a API libera para esta pessoa, na ordem em que aparecem. */
	acoes: { id: string; rotulo: string; perigosa?: boolean }[]
}

export interface EquipeProps {
	iniciais: string
	corretores: { valor: number; detalhe: string }
	correspondentes: { valor: number; detalhe: string }
	convites: { valor: number; detalhe: string }
	contagem: ContagemDaEquipe
	abaAtiva: AbaEquipe
	pessoas: PessoaDaEquipe[]
	/** "Buscar pessoa" (task 20): local, pelo nome ou e-mail — a equipe vem inteira e é curta. */
	busca?: string
	aoBuscar?: (texto: string) => void
	/**
	 * A aba é o recorte por perfil (o seletor "Todos os perfis" da task 20 repetia as abas e saiu, 125-A, C-5).
	 */
	aoTrocarAba?: (aba: AbaEquipe) => void
	/** A `trocar` da barra: sem dimensões, só o "Limpar tudo" a chama, com `busca: null` (a URL perde a busca na hora). */
	aoTrocarFiltros?: (mudancas: MudancaDeFiltros) => void
	/**
	 * As pessoas que a lista mostra depois da busca local, para o "N de M" (M é a contagem da aba ativa); indefinido
	 * enquanto a lista relê.
	 */
	total?: number
	aoAgir?: (pessoaId: string, acaoId: string) => void
	/** A ação em andamento (`"<pessoa>:<acao>"`): o link dela gira. */
	ocupada?: string | null
	/**
	 * O "Convidar usuário" da navbar, que abre o diálogo de convite. Opcional só para as stories:
	 * sem ele o botão continua com a cara do pen, sem ação.
	 */
	aoConvidar?: () => void
	/**
	 * A mesma tela vista pelo Gerente (D03, Hznv4): o menu dele com Equipe em destaque, e a aba dos
	 * administradores, que a API já conta como `GERENTE`, com o nome dele.
	 */
	doGerente?: boolean
	/** O diálogo de desativar e o aviso de erro, por cima da tela. */
	sobreposicao?: ReactNode
	/**
	 * O painel da distribuição automática dos leads (21/12), abaixo das pessoas. Mora aqui até a aba "Corretores" da
	 * 130.4 existir; é um bloco solto, que muda de tela sem levar nada da Equipe.
	 */
	distribuicao?: ReactNode
}

/** A11 · Admin — equipe (JK41B); D03 · Gerente (Hznv4). */
export function Equipe(props: EquipeProps) {
	// a API da task 92 manda o campo em toda linha (nulo sem número); a de antes, em nenhuma
	const comContato = props.pessoas.some(p => p.whatsapp !== undefined)
	const maisAcoes = Math.max(0, ...props.pessoas.map(p => p.acoes.length))
	const abas = ABAS.filter(aba => aba.id !== 'FINANCEIRO' || 'FINANCEIRO' in props.contagem)
	const rotuloDaAba = (aba: { id: AbaEquipe; rotulo: string }) =>
		props.doGerente && aba.id === 'ADMINISTRADORES' ? 'Gerentes' : aba.rotulo
	return (
		// O pen do admin destaca "Visão geral" nesta tela, que não é item do menu dele — achado contra
		// o pen, espelhado até o desenho decidir. No menu do Gerente, Equipe é item.
		<TelaHub
			navbar={{
				...(props.doGerente ? NAVBAR_DO_GERENTE : {}),
				ativa: props.doGerente ? 'equipe' : 'visao-geral',
				iniciais: props.iniciais,
				acao: {
					rotulo: 'Convidar usuário',
					icone: UserPlus,
					iconeNoCelular: Plus,
					aoClicar: props.aoConvidar ?? (() => {}),
				},
			}}
		>
			<Cabecalho
				titulo="Equipe"
				subtitulo={`${props.contagem.TODOS} pessoas · correspondente entra quando o corretor sinaliza a documentação anexada`}
			/>
			<div className="dwhub-indicadores dwhub-indicadores-retangulares">
				<Indicador
					rotulo="CORRETORES ATIVOS"
					tom="info"
					icone={BriefcaseBusiness}
					valor={String(props.corretores.valor)}
					detalhe={props.corretores.detalhe}
				/>
				<Indicador
					rotulo="CORRESPONDENTES ATIVOS"
					tom="info"
					icone={Landmark}
					valor={String(props.correspondentes.valor)}
					detalhe={props.correspondentes.detalhe}
				/>
				<Indicador
					rotulo="CONVITES PENDENTES"
					tom="warn"
					icone={Mail}
					valor={String(props.convites.valor)}
					detalhe={props.convites.detalhe}
				/>
			</div>
			{/*
			  A barra de filtros (125-A, C-2) sem dimensões: o "Filtrar por perfil" saiu (C-5, repetia as abas); ficam as
			  abas, a busca local e o "N de M" (a busca é local, e o "N" são as linhas que sobram dela).
			*/}
			<BarraDeFiltros
				abas={
					<Abas
						ativa={props.abaAtiva}
						aoTrocar={aba => props.aoTrocarAba?.(aba as AbaEquipe)}
						abas={abas.map(aba => ({
							...aba,
							rotulo: rotuloDaAba(aba),
							contagem: props.contagem[aba.id] ?? 0,
						}))}
					/>
				}
				dimensoes={[]}
				aoTrocar={props.aoTrocarFiltros ?? (() => {})}
				busca={{
					placeholder: 'Buscar pessoa',
					valor: props.busca ?? '',
					aoMudar: props.aoBuscar ?? (() => {}),
				}}
				total={{ total: props.total, daAba: props.contagem[props.abaAtiva], unidade: ['pessoa', 'pessoas'] }}
			/>
			<Painel
				titulo="Pessoas"
				subtitulo="Perfil, carga atual e situação do acesso"
				// o mesmo diálogo do "Convidar usuário" da navbar (D03.3); era uma âncora `#convidar` solta
				acao={{ rotulo: 'Convidar usuário', aoClicar: props.aoConvidar }}
			>
				<section
					className="dwhub-equipe-tabela"
					data-com-contato={comContato || undefined}
					data-acoes-largas={maisAcoes > 2 || undefined}
					aria-label="Pessoas da equipe"
					// biome-ignore lint/a11y/noNoninteractiveTabindex: região rolável precisa receber foco para as setas do teclado
					tabIndex={0}
				>
					<Tabela
						respiro={10}
						vazio={
							props.busca?.trim()
								? 'Ninguém da equipe com esse nome ou e-mail.'
								: props.abaAtiva === 'TODOS'
									? 'Ninguém na equipe ainda.'
									: 'Ninguém neste perfil.'
						}
						colunas={[
							{ rotulo: 'PESSOA' },
							...(comContato ? [{ rotulo: 'CONTATO', largura: 120 }] : []),
							{ rotulo: 'PERFIL', largura: 200 },
							{ rotulo: 'CARTEIRA / CARGA', largura: 170, alinhar: 'right' },
							{ rotulo: 'ÚLTIMA ATIVIDADE', largura: 140, alinhar: 'right' },
							{ rotulo: 'SITUAÇÃO', largura: 175 },
							// três ações na linha (Redistribuir, Trocar papel, Desativar: task 25) pedem a coluna do D03
							{ rotulo: 'AÇÕES', largura: maisAcoes > 2 ? 280 : 190, acoes: true },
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
								...(comContato
									? [<BotaoWhatsApp key="contato" forma="link" telefone={p.whatsapp ?? null} de={p.nome} />]
									: []),
								p.perfil,
								p.carga ?? '—',
								p.ultimaAtividade ?? '—',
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
				</section>
			</Painel>
			{props.distribuicao}
			{props.sobreposicao}
		</TelaHub>
	)
}
