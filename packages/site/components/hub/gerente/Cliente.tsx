import {
	Check,
	Handshake,
	HousePlus,
	Info,
	type LucideIcon,
	UserPen,
	UserRoundCheck,
	UserRoundCog,
} from 'lucide-react'
import Link from 'next/link'
import type { ReactNode, Ref } from 'react'
import { Abas } from '../Abas'
import { Botao } from '../Botao'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { CabecalhoEntidade } from '../CabecalhoEntidade'
import { Colunas } from '../Colunas'
import { EntraAoTrocar } from '../EntraAoTrocar'
import { LinhaDoTempo, type PassoLinhaDoTempo } from '../LinhaDoTempo'
import { ListaDados } from '../ListaDados'
import { ListaPessoas, type PessoaResponsavel } from '../ListaPessoas'
import { AREAS_DO_CORRETOR } from '../Navbar'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_GERENTE } from './navbar'

export type AbaCliente =
	| 'RESUMO'
	| 'INTERESSES'
	| 'DOCUMENTOS'
	| 'NEGOCIACAO'
	| 'FINANCIAMENTO'
	| 'VISITAS'
	| 'HISTORICO'

const ABAS: { id: AbaCliente; rotulo: string }[] = [
	{ id: 'RESUMO', rotulo: 'Resumo' },
	{ id: 'INTERESSES', rotulo: 'Interesses' },
	{ id: 'DOCUMENTOS', rotulo: 'Documentos' },
	{ id: 'NEGOCIACAO', rotulo: 'Negociação' },
	{ id: 'FINANCIAMENTO', rotulo: 'Financiamento' },
	{ id: 'VISITAS', rotulo: 'Visitas' },
	{ id: 'HISTORICO', rotulo: 'Histórico' },
]

export interface ClienteProps {
	iniciaisUsuario: string
	cliente: { nome: string; iniciais: string; dados: string; etapa: { rotulo: string; tom: TomSelo } }
	/** Contagem por aba; aba sem número não entra. */
	contagem: Partial<Record<AbaCliente, number>>
	abaAtiva: AbaCliente
	jornada: PassoLinhaDoTempo[]
	responsaveis: PessoaResponsavel[]
	/**
	 * null quando o cliente não tem unidade em vista: o painel some (ou fica só com o "Registrar
	 * interesse"). `titulo` troca o "Imóvel em negociação" do pen quando a unidade é só do interesse.
	 */
	unidade: { titulo?: string; href: string; dados: { rotulo: string; valor: string }[] } | null
	/** A mesma tela vista pelo corretor (B16): navbar dele e sem as trocas de responsável. */
	doCorretor?: boolean
	/**
	 * O número inteiro, para o WhatsApp no cabeçalho: o corretor da carteira e, desde a task 92, o Gerente
	 * recebem da API. Fica no cabeçalho, e não nas abas, para estar à mão em todas elas.
	 */
	telefoneParaContato?: string | null
	/** A mesma tela vista pelo Gerente (D05, m4HQL): só leitura, sem botão nem troca de responsável. */
	doGerente?: boolean
	aoTrocarAba?: (aba: AbaCliente) => void
	aoTrocarCorretor?: () => void
	aoAbrirNegociacao?: () => void
	/**
	 * A entrada fixa para registrar interesse (task 17, B14), no painel da unidade do Resumo. Só do
	 * corretor e sem negociação viva; sem ela, o botão não aparece.
	 */
	aoRegistrarInteresse?: () => void
	/**
	 * O bloco "Pré-aprovação do app" (task 29, frente 4, y2F4k), entre o cabeçalho e as abas: a revisão que a negociação
	 * espera. Vale em todas as abas.
	 */
	preAprovacao?: ReactNode
	/**
	 * A pré-análise órfã (task 106.5, E-3b, d2fJ5Q), entre o cabeçalho e as abas: a lista dos correspondentes ativos,
	 * com um marcado, e o "Atribuir", que abre a confirmação. Só o Gerente recebe; sem ela, o painel não aparece.
	 */
	preAnaliseOrfa?: PainelDaPreAnaliseOrfaProps
	/**
	 * A pré-aprovação do app ainda em análise: o "Iniciar negociação" aparece apagado, com "espera a pré-aprovação" ao
	 * lado (y2F4k), no lugar da ação. A API recusa a negociação até lá (`CREDITO_NAO_LIBERADO`).
	 */
	esperaPreAprovacao?: boolean
	/** O "Editar contato" do cabeçalho (task 29): e-mail e telefone do cadastro. */
	aoEditarContato?: () => void
	/** O corpo de hoje é só da aba Resumo; nas outras, o aviso de "ainda não implementado". */
	conteudoDaAba?: ReactNode
	/**
	 * O próximo passo do corretor com este cliente (teste de 28/09). Com ele, o botão do cabeçalho e
	 * o verde da navbar somem — a ação do passo fica só no card, que toma o lugar do "Quem cuida"
	 * (inútil para quem cuida) no resumo.
	 */
	proximoPasso?: {
		titulo: string
		detalhe: string
		/** `verde`: o "Iniciar negociação" (task 56); os outros passos seguem no primário. */
		botao?: {
			rotulo: string
			icone: LucideIcon
			aoClicar: () => void
			ocupado?: boolean
			variante?: 'primario' | 'verde'
		}
		erro?: string
		/** A negociação ainda lendo: o card mostra o esqueleto no lugar do texto parado. */
		carregando?: boolean
	}
	/**
	 * O título do card "Próximo passo", que recebe o foco quando a ação tira da tela o botão que o tinha (106.4: a
	 * recusa do "Iniciar negociação" relida já em outro passo).
	 */
	refDoTituloDoPasso?: Ref<HTMLHeadingElement>
}

export interface PainelDaPreAnaliseOrfaProps {
	/** Os ativos com o papel (a régua da API); `disponivel` falso leva o selo "Indisponível", e ainda pode ser escolhido. */
	correspondentes: readonly { id: string; nome: string; disponivel: boolean }[]
	/** O marcado (`correspondenteEscolhido`); nulo só sem ninguém na lista. */
	escolhido: string | null
	aoEscolher: (id: string) => void
	aoAtribuir: () => void
	/**
	 * A releitura da B16 não veio (depois da atribuição, da recusa ou da falha depois do commit): o "Atribuir" não fica
	 * ligado sobre o dado velho, e o painel manda atualizar a página.
	 */
	desatualizado?: boolean
}

/**
 * B16.1 · Pré-análise sem correspondente (PCkT0): a escolha fica no painel (o desenho vence a E-3b(2), decisão da
 * orquestradora), e o "Atribuir" só abre a confirmação.
 */
function PainelDaPreAnaliseOrfa(props: PainelDaPreAnaliseOrfaProps) {
	// ninguém ativo para receber: não há o que escolher, e o remédio é na Equipe (sem fieldset vazio nem "Atribuir" morto)
	if (props.correspondentes.length === 0)
		return (
			<section
				className="dwhub-painel"
				aria-label="Pré-análise sem correspondente"
				data-slot="pre-analise-orfa"
			>
				<header className="dwhub-painel-cabecalho">
					<div className="dwhub-painel-copy">
						<h2>Pré-análise sem correspondente</h2>
						<p>
							Nenhum correspondente ativo para receber. Ative ou convide um em{' '}
							<Link href="/dwhub/equipe">Equipe</Link>.
						</p>
					</div>
				</header>
			</section>
		)
	return (
		<section
			className="dwhub-painel"
			aria-label="Pré-análise sem correspondente"
			data-slot="pre-analise-orfa"
		>
			<header className="dwhub-painel-cabecalho">
				<div className="dwhub-painel-copy">
					<h2>Pré-análise sem correspondente</h2>
					<p>
						Os documentos do cliente esperam análise e nenhum correspondente está com eles. Escolha quem faz a
						pré-análise.
					</p>
				</div>
				<Botao
					variante="primario"
					icone={UserRoundCheck}
					desabilitado={!props.escolhido || props.desatualizado}
					aoClicar={props.aoAtribuir}
				>
					Atribuir
				</Botao>
			</header>
			<div className="dwhub-painel-corpo">
				<fieldset className="dwhub-opcoes" data-slot="correspondentes-da-pre-analise">
					<legend className="dwhub-sr">Correspondente</legend>
					{props.correspondentes.map(c => (
						<label
							key={c.id}
							className="dwhub-opcao"
							data-slot="opcao"
							data-escolhida={props.escolhido === c.id || undefined}
						>
							<input
								type="radio"
								name="correspondente-da-pre-analise"
								value={c.id}
								checked={props.escolhido === c.id}
								onChange={() => props.aoEscolher(c.id)}
							/>
							<span className="dwhub-opcao-marca">
								{props.escolhido === c.id ? <Check size={12} strokeWidth={3} /> : null}
							</span>
							{c.nome}
							{c.disponivel ? null : <Selo tom="warn">Indisponível</Selo>}
						</label>
					))}
				</fieldset>
				{props.desatualizado ? (
					<Nota tom="warn" icone={Info}>
						Atualize a página para ver a situação de agora.
					</Nota>
				) : null}
			</div>
		</section>
	)
}

/** A04 · Admin — cliente, jornada única (M6Ly8); B16 · Corretor (RAxNU); D05 · Gerente (m4HQL). */
export function Cliente(props: ClienteProps) {
	const { cliente } = props
	// Secundário: a ação principal da tela é a do card "Próximo passo" (PR #112).
	const registrarInteresse = props.aoRegistrarInteresse ? (
		<Botao variante="secundario" icone={HousePlus} aoClicar={props.aoRegistrarInteresse}>
			Registrar interesse
		</Botao>
	) : null
	return (
		<TelaHub
			navbar={{
				ativa: 'clientes',
				iniciais: props.iniciaisUsuario,
				...(props.doCorretor ? { areas: AREAS_DO_CORRETOR } : {}),
				...(props.doGerente ? NAVBAR_DO_GERENTE : {}),
				// Sem verde na navbar: com próximo passo (corretor), a ação vive só no card do resumo (três
				// botões iguais na mesma tela, teste de 28/09); sem ele, a "Nova ação" do pen não tem
				// definição e saiu em 29/09 (A6).
			}}
		>
			<CabecalhoEntidade
				iniciais={cliente.iniciais}
				nome={cliente.nome}
				dados={cliente.dados}
				selo={<Selo tom={cliente.etapa.tom}>{cliente.etapa.rotulo}</Selo>}
			>
				{/* o corretor sempre (sem número, "sem telefone cadastrado"); o Gerente, com o número (task 92) */}
				{props.doCorretor || props.telefoneParaContato ? (
					<BotaoWhatsApp telefone={props.telefoneParaContato ?? null} de={cliente.nome} />
				) : null}
				{props.aoEditarContato ? (
					<Botao variante="secundario" icone={UserPen} aoClicar={props.aoEditarContato}>
						Editar contato
					</Botao>
				) : null}
				{props.doCorretor || props.doGerente ? null : (
					<Botao variante="secundario" icone={UserRoundCog} aoClicar={props.aoTrocarCorretor}>
						Trocar corretor
					</Botao>
				)}
				{props.esperaPreAprovacao ? (
					<>
						<span className="dwhub-cabecalho-espera">espera a pré-aprovação</span>
						<Botao variante="apagado" icone={Handshake} desabilitado dica="Espera a pré-aprovação do app">
							Iniciar negociação
						</Botao>
					</>
				) : props.doGerente || props.proximoPasso ? null : (
					<Botao
						variante="verde"
						icone={Handshake}
						desabilitado={!props.aoAbrirNegociacao}
						dica={props.aoAbrirNegociacao ? undefined : 'O cliente já tem negociação aberta'}
						aoClicar={props.aoAbrirNegociacao}
					>
						Iniciar negociação
					</Botao>
				)}
			</CabecalhoEntidade>
			{props.preAprovacao}
			{props.preAnaliseOrfa ? <PainelDaPreAnaliseOrfa {...props.preAnaliseOrfa} /> : null}
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaCliente)}
				abas={ABAS.map(aba => ({ ...aba, contagem: props.contagem[aba.id] }))}
			/>
			<EntraAoTrocar chave={props.abaAtiva}>
				{props.abaAtiva === 'RESUMO' ? (
					<Colunas
						lateral={
							<>
								{props.proximoPasso ? (
									<EntraAoTrocar chave={props.proximoPasso.titulo}>
										<Painel
											titulo="Próximo passo"
											subtitulo={props.proximoPasso.titulo}
											refDoTitulo={props.refDoTituloDoPasso}
										>
											<div className="dwhub-pendencia">
												{props.proximoPasso.carregando ? (
													<div role="status" className="dwhub-esqueleto-cabecalho">
														<span className="dwhub-sr">Carregando o próximo passo…</span>
														<span className="dwhub-osso" style={{ width: '80%', height: 14 }} />
														<span className="dwhub-osso" style={{ width: '55%', height: 14 }} />
														<span className="dwhub-osso" style={{ width: 180, height: 48 }} />
													</div>
												) : (
													<p>{props.proximoPasso.detalhe}</p>
												)}
												{props.proximoPasso.botao ? (
													<Botao
														variante={props.proximoPasso.botao.variante ?? 'primario'}
														icone={props.proximoPasso.botao.icone}
														carregando={props.proximoPasso.botao.ocupado}
														aoClicar={props.proximoPasso.botao.aoClicar}
													>
														{props.proximoPasso.botao.rotulo}
													</Botao>
												) : null}
												{props.proximoPasso.erro ? (
													<p className="dwhub-erro" role="alert">
														{props.proximoPasso.erro}
													</p>
												) : null}
											</div>
										</Painel>
									</EntraAoTrocar>
								) : (
									<Painel titulo="Quem cuida" subtitulo="Time responsável por este cliente">
										<ListaPessoas
											pessoas={props.responsaveis}
											trocavel={!props.doCorretor && !props.doGerente}
										/>
									</Painel>
								)}
								{props.unidade ? (
									<Painel
										titulo={props.unidade.titulo ?? 'Imóvel em negociação'}
										acao={{ rotulo: 'Ver imóvel', href: props.unidade.href }}
									>
										<ListaDados dados={props.unidade.dados} />
										{registrarInteresse ? (
											<div className="dwhub-pendencia" data-continua>
												{registrarInteresse}
											</div>
										) : null}
									</Painel>
								) : registrarInteresse ? (
									<Painel titulo="Imóvel de interesse">
										<div className="dwhub-pendencia">
											<p>O cliente ainda não tem imóvel em vista.</p>
											{registrarInteresse}
										</div>
									</Painel>
								) : null}
							</>
						}
					>
						<Painel titulo="Jornada" subtitulo="Uma linha do tempo só, do primeiro contato à entrega">
							<LinhaDoTempo passos={props.jornada} />
						</Painel>
					</Colunas>
				) : (
					props.conteudoDaAba
				)}
			</EntraAoTrocar>
		</TelaHub>
	)
}
