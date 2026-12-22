import {
	BadgeCheck,
	Calculator,
	Check,
	CircleArrowLeft,
	CircleArrowRight,
	Download,
	FileCheck,
	FileUp,
	Hash,
	Landmark,
	type LucideIcon,
	MessageSquareText,
	Send,
	Signature,
	TriangleAlert,
	UserPlus,
	Wrench,
} from 'lucide-react'
import { type ReactNode, useRef } from 'react'
import type { FinanceiroLido } from '@/lib/hub/financeiro'
import { navegar } from '@/lib/hub/navegacao'
import { CONFORMIDADE_ESPERA_O_CORRETOR, correcaoComOCorretor } from '@/lib/hub/retornoDoProcesso'
import { Abas } from '../Abas'
import { AbaHistorico } from '../AbasDeLeitura'
import { Botao } from '../Botao'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { CabecalhoEntidade } from '../CabecalhoEntidade'
import { Colunas } from '../Colunas'
import { EntraAoTrocar } from '../EntraAoTrocar'
import { LinhaDoTempo, type PassoLinhaDoTempo } from '../LinhaDoTempo'
import { ListaDocumentos, type SituacaoDocumentoLista } from '../ListaDocumentos'
import { AREAS_DO_CORRESPONDENTE, AREAS_DO_GERENTE } from '../Navbar'
import { Painel } from '../Painel'
import { PainelDoFinanceiro } from '../PainelDoFinanceiro'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'
import { type SimulacaoNaLista, Simulacoes } from './Simulacoes'

/** O que o processo admite agora — a API decide, a tela só mostra (ver a spec da C02). */
export type AcaoDoProcesso =
	/** A análise de crédito, com os documentos recebidos (task 65). */
	| 'REGISTRAR_ANALISE_DE_CREDITO'
	/** Junto da análise: o diálogo dela aceita o print e a descrição (task 96). Com a API de antes, não vem. */
	| 'ANEXOS_DA_ANALISE'
	| 'REGISTRAR_CONFORMIDADE'
	/** Outra inconformidade: cabe mesmo com a correção do corretor aberta, que tira a conformidade. */
	| 'REGISTRAR_INCONFORMIDADE'
	| 'CADASTRAR_SIMULACAO'
	/** O formulário em branco para o cliente assinar (task 03): até o assinado chegar, troca o arquivo. */
	| 'LIBERAR_FORMULARIO'
	/** O formulário assinado chegou em mãos (task 03). */
	| 'REGISTRAR_ASSINADO_RECEBIDO'
	| 'REGISTRAR_ENVIO'
	| 'AVANCAR_ETAPA'
	| 'REENVIAR'
	/**
	 * A volta à simulação depois do aceite (task 87, reunião de 08/10): o banco mudou as condições. Fica no
	 * painel da aba Simulações, e não no "O que fazer agora": é a correção do fluxo, não o próximo passo.
	 */
	| 'REFAZER_SIMULACAO'
	/** O PDF assinado que o corretor subiu (task 88), para mandar ao banco. Em qualquer etapa. */
	| 'BAIXAR_ASSINADO'
	/** Só a gerente, no lugar do corretor (pedido da Jhulyenne, 21/12): o aceite, a entrevista e o contrato. */
	| 'REGISTRAR_ACEITE'
	| 'REGISTRAR_ENTREVISTA'
	| 'REGISTRAR_CONTRATO'
	/** O envio feito por fora pela gerente, sem protocolo (revisão da #441): quem tem o processo completa depois. */
	| 'REGISTRAR_PROTOCOLO'
	/** O "Corrigido" da gerente no lugar do corretor (segunda revisão da #441), com a correção dele aberta. */
	| 'MARCAR_CORRIGIDO'

/** `TipoRetorno` da API: em conformidade ou não. */
export type TipoRetorno = 'CONFORMIDADE' | 'INCONFORMIDADE'

const RETORNO: Record<TipoRetorno, { icone: LucideIcon; tom: 'green' | 'warn' | 'danger' }> = {
	CONFORMIDADE: { icone: Check, tom: 'green' },
	INCONFORMIDADE: { icone: TriangleAlert, tom: 'danger' },
}

/**
 * A aba Histórico saiu da tela em 29/09 (A6), até existir a leitura dos eventos do processo; voltou com a
 * task 19 (`GET /hub/correspondente/processos/:id/historico`).
 */
export type AbaDoProcesso = 'ETAPAS' | 'DOCUMENTOS' | 'SIMULACOES' | 'RETORNOS' | 'HISTORICO'

export interface ProcessoProps {
	iniciaisUsuario: string
	/** A gerente abre a C02 desde 21/12: o menu dela, e não o do correspondente. */
	daGerente?: boolean
	/**
	 * O "Avançar para…" e o "Voltar para…" da gerente (21/12), cada um só com destino que a API oferece. Sem eles,
	 * os botões não aparecem.
	 */
	aoAvancarPara?: () => void
	aoVoltarPara?: () => void
	/**
	 * Por que a gerente não tem "Avançar para…" nem "Voltar para…" agora (segunda revisão da #441): a correção aberta
	 * com o corretor. Fica no "O que fazer agora", junto do "Corrigido" que a desfaz.
	 */
	bloqueioDoForcar?: string
	/**
	 * O processo sem correspondente (revisão da #441): a gerente atribui um daqui, como na redistribuição da equipe.
	 * Sem ele, o botão não aparece.
	 */
	aoAtribuirCorrespondente?: () => void
	/** O envio sem protocolo (`REGISTRAR_PROTOCOLO`, revisão da #441): abre o diálogo que o completa. */
	aoRegistrarProtocolo?: () => void
	perfilHref?: string
	/** O rótulo desse destino no menu do avatar; viaja junto com o href. */
	perfilRotulo?: string
	processo: {
		/** "Ana Paula Santos · 2026-0841" */
		titulo: string
		iniciais: string
		situacao: { rotulo: string; tom: TomSelo }
		/** Unidade e quem cuida do cliente. */
		dados: string
		/** O nome do cliente e o do corretor, para o nome acessível de cada WhatsApp (task 92). */
		cliente?: string
		corretor?: string
		/**
		 * Com DDD, só dígitos (task 92, reunião de 08/10): o contato rápido com o cliente e com o corretor.
		 * Sem número (ou com a API de antes), o botão não aparece.
		 */
		whatsappDoCliente?: string | null
		whatsappDoCorretor?: string | null
	}
	acoes: AcaoDoProcesso[]
	contagem: { documentos: number; simulacoes: number; retornos: number }
	abaAtiva: AbaDoProcesso
	aoTrocarAba?: (aba: AbaDoProcesso) => void
	/** O conteúdo da aba Histórico (task 19), ligado à API pela conectada; sem ele, a aba diz que não há nada. */
	historico?: ReactNode
	etapas: PassoLinhaDoTempo[]
	retornos: { id: string; tipo: TipoRetorno; titulo: string; detalhe: string }[]
	/** `aoCancelar`: o pedido de documento personalizado que o correspondente pode cancelar (task 97). */
	documentos: {
		id: string
		nome: string
		situacao: SituacaoDocumentoLista
		href?: string
		aoCancelar?: () => void
	}[]
	/**
	 * O "Pedir documento" da aba Documentos (task 89): um documento fora da lista, pedido ao corretor ou
	 * já anexado. Sem a prop (negociação encerrada, ou a API de antes), a aba não oferece.
	 */
	aoPedirDocumento?: () => void
	simulacoes: SimulacaoNaLista[]
	/** Para onde cada ação leva; a que não é navegação (envio, avançar) chega por `aoAgir`. */
	hrefs: { retorno: string; simulacao: string; pendencia: string }
	aoAgir?: (acao: AcaoDireta) => void
	/** A ação em andamento: o botão dela gira e nenhum dispara de novo até ela acabar. */
	ocupada?: AcaoDireta | 'LIBERAR_FORMULARIO' | 'BAIXAR_ASSINADO' | null
	/**
	 * "Liberar formulário" (task 03): o PDF escolhido no seletor do navegador. Sem ele, o botão não
	 * aparece. `formularioLiberado` troca o rótulo para "Trocar formulário".
	 */
	aoLiberarFormulario?: (arquivo: File) => void
	formularioLiberado?: boolean
	/** "Baixar formulário assinado" (task 88): o PDF que o corretor subiu. Sem ele, o botão não aparece. */
	aoBaixarAssinado?: () => void
	/**
	 * "Adicionar etapa" no painel Etapas (task 67): uma anotação na linha do tempo da negociação. Sem
	 * ele (negociação encerrada, API de antes da task), o painel não oferece a ação.
	 */
	aoAdicionarEtapa?: () => void
	/** "Registrar análise de crédito" (task 65): abre o diálogo. Só aparece quando a API oferece a ação. */
	aoRegistrarCredito?: () => void
	/** "Refazer simulação" (task 87): abre o diálogo do motivo. Só aparece quando a API oferece a ação. */
	aoRefazerSimulacao?: () => void
	/** O pós-conformidade que este processo abriu (task 69): o correspondente lê, na lateral. */
	financeiro?: FinanceiroLido | null
	/**
	 * A análise de crédito com o que o correspondente anexou (task 96): o resumo, a descrição e o
	 * download do print. Só com descrição ou print; sem eles, o resumo já está na linha da etapa.
	 */
	analiseDeCredito?: {
		resumo: string
		descricao: string | null
		/** Sem ele, a análise não tem print. */
		aoBaixarPrint?: () => void
		baixandoPrint?: boolean
	} | null
}

/** As ações que a C02 dispara direto, sem navegar nem escolher arquivo. */
export type AcaoDireta =
	| 'REGISTRAR_ENVIO'
	| 'AVANCAR_ETAPA'
	| 'REENVIAR'
	| 'REGISTRAR_ASSINADO_RECEBIDO'
	| 'REGISTRAR_ACEITE'
	| 'REGISTRAR_ENTREVISTA'
	| 'REGISTRAR_CONTRATO'
	| 'MARCAR_CORRIGIDO'

/** As ações da gerente no lugar do corretor (21/12): o rótulo e o ícone do botão. */
const NO_LUGAR_DO_CORRETOR: { acao: AcaoDireta & AcaoDoProcesso; rotulo: string; icone: LucideIcon }[] = [
	{ acao: 'MARCAR_CORRIGIDO', rotulo: 'Corrigido', icone: Wrench },
	{ acao: 'REGISTRAR_ACEITE', rotulo: 'Registrar aceite da simulação', icone: Check },
	{ acao: 'REGISTRAR_ENTREVISTA', rotulo: 'Registrar entrevista da renda', icone: MessageSquareText },
	{ acao: 'REGISTRAR_CONTRATO', rotulo: 'Registrar contrato assinado', icone: Signature },
]

const pode = (props: ProcessoProps, acao: AcaoDoProcesso) => props.acoes.includes(acao)

/**
 * C02 · Correspondente — processo de financiamento (D9JHcC). Desde a task 55 a tela não mostra botão
 * bloqueado: a ação que o processo não admite agora some, e o "Registrar conformidade" mora só no
 * "O que fazer agora" (a navbar o repetia, e bloqueado na maior parte das etapas).
 */
export function Processo(props: ProcessoProps) {
	const { processo, contagem } = props
	const ir = (href: string) => () => navegar(href)
	const seletorDoFormulario = useRef<HTMLInputElement>(null)
	return (
		<TelaHub
			navbar={{
				ativa: props.daGerente ? 'clientes' : 'financiamentos',
				areas: props.daGerente ? AREAS_DO_GERENTE : AREAS_DO_CORRESPONDENTE,
				iniciais: props.iniciaisUsuario,
				perfilHref: props.perfilHref,
				perfilRotulo: props.perfilRotulo,
			}}
		>
			<CabecalhoEntidade
				iniciais={processo.iniciais}
				nome={processo.titulo}
				dados={processo.dados}
				selo={<Selo tom={processo.situacao.tom}>{processo.situacao.rotulo}</Selo>}
			>
				{processo.whatsappDoCliente ? (
					<BotaoWhatsApp
						telefone={processo.whatsappDoCliente}
						rotulo="WhatsApp do cliente"
						de={processo.cliente}
					/>
				) : null}
				{processo.whatsappDoCorretor ? (
					<BotaoWhatsApp
						telefone={processo.whatsappDoCorretor}
						rotulo="WhatsApp do corretor"
						de={processo.corretor}
					/>
				) : null}
				{props.aoRegistrarProtocolo && pode(props, 'REGISTRAR_PROTOCOLO') ? (
					<Botao variante="secundario" icone={Hash} aoClicar={props.aoRegistrarProtocolo}>
						Registrar protocolo
					</Botao>
				) : null}
				{props.aoAtribuirCorrespondente ? (
					<Botao variante="secundario" icone={UserPlus} aoClicar={props.aoAtribuirCorrespondente}>
						Atribuir correspondente
					</Botao>
				) : null}
				{props.aoVoltarPara ? (
					<Botao variante="secundario" icone={CircleArrowLeft} aoClicar={props.aoVoltarPara}>
						Voltar para…
					</Botao>
				) : null}
				{props.aoAvancarPara ? (
					<Botao variante="secundario" icone={CircleArrowRight} aoClicar={props.aoAvancarPara}>
						Avançar para…
					</Botao>
				) : null}
				{pode(props, 'REGISTRAR_INCONFORMIDADE') ? (
					<Botao variante="secundario" icone={TriangleAlert} aoClicar={ir(props.hrefs.pendencia)}>
						Pedir correção ao corretor
					</Botao>
				) : null}
				{pode(props, 'AVANCAR_ETAPA') || pode(props, 'REENVIAR') ? (
					<Botao
						variante="primario"
						icone={CircleArrowRight}
						carregando={props.ocupada === 'AVANCAR_ETAPA' || props.ocupada === 'REENVIAR'}
						aoClicar={() => props.aoAgir?.(pode(props, 'REENVIAR') ? 'REENVIAR' : 'AVANCAR_ETAPA')}
					>
						{pode(props, 'REENVIAR') ? 'Reenviar para análise' : 'Avançar etapa'}
					</Botao>
				) : null}
			</CabecalhoEntidade>
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDoProcesso)}
				abas={[
					{ id: 'ETAPAS', rotulo: 'Etapas' },
					{ id: 'DOCUMENTOS', rotulo: 'Documentos', contagem: contagem.documentos },
					{ id: 'SIMULACOES', rotulo: 'Simulações', contagem: contagem.simulacoes },
					{ id: 'RETORNOS', rotulo: 'Conformidade', contagem: contagem.retornos },
					{ id: 'HISTORICO', rotulo: 'Histórico' },
				]}
			/>
			<Colunas
				lateral={
					<>
						<Painel titulo="O que fazer agora">
							<div className="dwhub-acoes-empilhadas">
								{NO_LUGAR_DO_CORRETOR.filter(({ acao }) => pode(props, acao)).map(
									({ acao, rotulo, icone }) => (
										<Botao
											key={acao}
											variante="primario"
											icone={icone}
											carregando={props.ocupada === acao}
											aoClicar={() => props.aoAgir?.(acao)}
										>
											{rotulo}
										</Botao>
									),
								)}
								{pode(props, 'REGISTRAR_ANALISE_DE_CREDITO') && props.aoRegistrarCredito ? (
									<Botao variante="primario" icone={BadgeCheck} aoClicar={props.aoRegistrarCredito}>
										Registrar análise de crédito
									</Botao>
								) : null}
								{pode(props, 'REGISTRAR_ASSINADO_RECEBIDO') ? (
									<Botao
										variante="primario"
										icone={FileCheck}
										carregando={props.ocupada === 'REGISTRAR_ASSINADO_RECEBIDO'}
										aoClicar={() => props.aoAgir?.('REGISTRAR_ASSINADO_RECEBIDO')}
									>
										Registrar assinado recebido
									</Botao>
								) : null}
								{pode(props, 'LIBERAR_FORMULARIO') && props.aoLiberarFormulario ? (
									<>
										<Botao
											variante={props.formularioLiberado ? 'secundario' : 'primario'}
											icone={FileUp}
											carregando={props.ocupada === 'LIBERAR_FORMULARIO'}
											aoClicar={() => seletorDoFormulario.current?.click()}
										>
											{props.formularioLiberado ? 'Trocar formulário' : 'Liberar formulário'}
										</Botao>
										<input
											ref={seletorDoFormulario}
											type="file"
											accept="application/pdf,.pdf"
											hidden
											aria-hidden="true"
											tabIndex={-1}
											onChange={e => {
												const arquivo = e.currentTarget.files?.[0]
												// o mesmo arquivo de novo também dispara: o valor sai a cada escolha
												e.currentTarget.value = ''
												if (arquivo) props.aoLiberarFormulario?.(arquivo)
											}}
										/>
									</>
								) : null}
								{pode(props, 'REGISTRAR_CONFORMIDADE') ? (
									<Botao variante="primario" icone={Landmark} aoClicar={ir(props.hrefs.retorno)}>
										Registrar conformidade
									</Botao>
								) : null}
								{correcaoComOCorretor(props.acoes) ? (
									<p className="dwhub-vazio">{CONFORMIDADE_ESPERA_O_CORRETOR}</p>
								) : null}
								{props.bloqueioDoForcar ? <p className="dwhub-vazio">{props.bloqueioDoForcar}</p> : null}
								{pode(props, 'REENVIAR') ? (
									<Botao
										variante="secundario"
										icone={CircleArrowRight}
										carregando={props.ocupada === 'REENVIAR'}
										aoClicar={() => props.aoAgir?.('REENVIAR')}
									>
										Corrigido: reenviar para análise
									</Botao>
								) : null}
								{/* Em documentação enviada é a única ação: sem ela o painel ficava em branco. */}
								{pode(props, 'AVANCAR_ETAPA') && !pode(props, 'REENVIAR') ? (
									<Botao
										variante="primario"
										icone={CircleArrowRight}
										carregando={props.ocupada === 'AVANCAR_ETAPA'}
										aoClicar={() => props.aoAgir?.('AVANCAR_ETAPA')}
									>
										Avançar etapa
									</Botao>
								) : null}
								{pode(props, 'CADASTRAR_SIMULACAO') ? (
									<Botao variante="secundario" icone={Calculator} aoClicar={ir(props.hrefs.simulacao)}>
										Cadastrar nova simulação
									</Botao>
								) : null}
								{pode(props, 'REGISTRAR_INCONFORMIDADE') ? (
									<Botao variante="secundario" icone={TriangleAlert} aoClicar={ir(props.hrefs.pendencia)}>
										Pedir correção ao corretor
									</Botao>
								) : null}
								{pode(props, 'BAIXAR_ASSINADO') && props.aoBaixarAssinado ? (
									<Botao
										variante="secundario"
										icone={Download}
										carregando={props.ocupada === 'BAIXAR_ASSINADO'}
										aoClicar={props.aoBaixarAssinado}
									>
										Baixar formulário assinado
									</Botao>
								) : null}
								{pode(props, 'REGISTRAR_ENVIO') ? (
									<Botao
										variante="secundario"
										icone={Send}
										carregando={props.ocupada === 'REGISTRAR_ENVIO'}
										aoClicar={() => props.aoAgir?.('REGISTRAR_ENVIO')}
									>
										Registrar envio externo
									</Botao>
								) : null}
								{/* o "Refazer simulação" mora na aba Simulações, e baixar o assinado não é passo do processo:
								    sozinhos, o painel não tem o que fazer */}
								{props.acoes.every(acao => acao === 'REFAZER_SIMULACAO' || acao === 'BAIXAR_ASSINADO') ? (
									<p className="dwhub-vazio">
										Nada a fazer agora: o processo espera o corretor, o banco ou já terminou.
									</p>
								) : null}
							</div>
						</Painel>
						{props.analiseDeCredito ? (
							<Painel titulo="Análise de crédito" subtitulo={props.analiseDeCredito.resumo}>
								<div className="dwhub-pendencia">
									{props.analiseDeCredito.descricao ? <p>{props.analiseDeCredito.descricao}</p> : null}
									{props.analiseDeCredito.aoBaixarPrint ? (
										<Botao
											variante="secundario"
											icone={Download}
											carregando={props.analiseDeCredito.baixandoPrint}
											aoClicar={props.analiseDeCredito.aoBaixarPrint}
										>
											Baixar print
										</Botao>
									) : null}
								</div>
							</Painel>
						) : null}
						{/* Com quem troca a aba, troca aqui mesmo: o link para `?aba=RETORNOS` na mesma rota não
						    remonta a tela sem recarregar a página, e a aba ficava onde estava (revisão da N1). */}
						<Painel
							titulo="Conformidade"
							acao={
								props.aoTrocarAba
									? { rotulo: 'Ver todos', aoClicar: () => props.aoTrocarAba?.('RETORNOS') }
									: { rotulo: 'Ver todos', href: '?aba=RETORNOS' }
							}
						>
							<ListaRetornos retornos={props.retornos.slice(0, 2)} />
						</Painel>
						{props.financeiro ? <PainelDoFinanceiro financeiro={props.financeiro} /> : null}
					</>
				}
			>
				{/* só o conteúdo da aba entra de novo: a lateral é a mesma em toda aba, e o "Ver todos" dela,
				    que troca de aba, não pode perder o foco numa remontagem */}
				<EntraAoTrocar chave={props.abaAtiva}>
					<ConteudoDaAba {...props} />
				</EntraAoTrocar>
			</Colunas>
		</TelaHub>
	)
}

function ListaRetornos({ retornos }: { retornos: ProcessoProps['retornos'] }) {
	if (retornos.length === 0) return <p className="dwhub-vazio">Conformidade ainda não registrada.</p>
	return (
		<div className="dwhub-lista">
			{retornos.map(r => {
				const { icone: Icone, tom } = RETORNO[r.tipo]
				return (
					<div key={r.id} className="dwhub-linha-acao">
						<span className="dwhub-icone-tonal" data-tom={tom} data-tamanho="30">
							<Icone size={15} />
						</span>
						<span className="dwhub-linha-acao-copy">
							<strong className="dwhub-uma-linha">{r.titulo}</strong>
							<span>{r.detalhe}</span>
						</span>
					</div>
				)
			})}
		</div>
	)
}

function ConteudoDaAba(props: ProcessoProps) {
	switch (props.abaAtiva) {
		case 'DOCUMENTOS':
			return (
				<Painel
					titulo="Documentos"
					subtitulo="Os que valem de cada tipo · abra para revisar ou baixar"
					acao={
						props.aoPedirDocumento
							? { rotulo: 'Pedir documento', aoClicar: props.aoPedirDocumento }
							: undefined
					}
				>
					<ListaDocumentos documentos={props.documentos} />
				</Painel>
			)
		case 'SIMULACOES':
			return (
				<Painel
					titulo="Simulações"
					subtitulo="Histórico do processo"
					acao={
						pode(props, 'REFAZER_SIMULACAO') && props.aoRefazerSimulacao
							? { rotulo: 'Refazer simulação', aoClicar: props.aoRefazerSimulacao }
							: undefined
					}
				>
					<Simulacoes simulacoes={props.simulacoes} />
				</Painel>
			)
		case 'RETORNOS':
			return (
				<Painel titulo="Conformidade" subtitulo="Mais recente primeiro">
					<ListaRetornos retornos={props.retornos} />
				</Painel>
			)
		case 'HISTORICO':
			return (
				props.historico ?? (
					<AbaHistorico
						subtitulo="Tudo o que foi feito neste processo, do mais recente"
						total={0}
						eventos={[]}
					/>
				)
			)
		default:
			return (
				<Painel
					titulo="Etapas"
					subtitulo="Você registra aqui o que trocou com o banco fora do Hub"
					acao={
						props.aoAdicionarEtapa
							? { rotulo: 'Adicionar etapa', aoClicar: props.aoAdicionarEtapa }
							: undefined
					}
				>
					<LinhaDoTempo passos={props.etapas} />
				</Painel>
			)
	}
}
