import {
	BadgeCheck,
	CircleArrowRight,
	CircleX,
	Download,
	Eye,
	FileCheck,
	FilePlus,
	FileUp,
	KeyRound,
	MessageSquareText,
	Paperclip,
	Repeat,
	Stamp,
	TriangleAlert,
} from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { type ReactNode, useRef } from 'react'
import type { EstadoDoBotao } from '@/lib/hub/acoesDaNegociacao'
import { type DesistenciaAvisada, notaDaDesistencia, rotuloDoAvisar } from '@/lib/hub/desistencia'
import type { FinanceiroLido } from '@/lib/hub/financeiro'
import { listaPorExtenso } from '@/lib/hub/formatar'
import { Abas } from '../Abas'
import { Botao } from '../Botao'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { CabecalhoEntidade } from '../CabecalhoEntidade'
import { Colunas } from '../Colunas'
import { EntraAoTrocar } from '../EntraAoTrocar'
import { LinhaDoTempo, type PassoLinhaDoTempo } from '../LinhaDoTempo'
import { ListaDados } from '../ListaDados'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { PainelDoFinanceiro } from '../PainelDoFinanceiro'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'

export type AbaDaNegociacao = 'JORNADA' | 'DOCUMENTOS' | 'FINANCIAMENTO' | 'VISITAS' | 'HISTORICO'

export interface NegociacaoDoCorretorProps {
	iniciais: string
	cliente: { iniciais: string; nome: string }
	etapa: { rotulo: string; tom: TomSelo }
	/** "Reserva do Vale · T2 · 704  ·  R$ 342.000  ·  negociação iniciada em 18/08" */
	dados: string
	abaAtiva: AbaDaNegociacao
	passos: PassoLinhaDoTempo[]
	/** O que o correspondente registrou; null enquanto não há processo aberto. */
	financiamento: { rotulo: string; valor: string }[] | null
	/**
	 * O WhatsApp do correspondente do processo (task 92, reunião de 08/10): o contato rápido entre os dois.
	 * Sem número, ou com a API de antes, o link não aparece.
	 */
	whatsappDoCorrespondente?: { telefone: string; nome: string | null } | null
	/**
	 * O pós-conformidade (task 69), abaixo do financiamento; sem ele (antes da conformidade, ou a API de
	 * antes), nada. O corretor lê; a `acao` é do Gerente na D05, quando a API a oferece.
	 */
	financeiro?: { lido: FinanceiroLido; acao?: { rotulo: string; aoClicar: () => void } } | null
	/** O painel do financiamento sem processo vivo e sem sinalização (`textoSemProcesso`). */
	semProcesso?: string
	/** A pendência aberta com o corretor; null quando não há. */
	pendencia: { subtitulo: string; texto: string } | null
	/** Os botões pela etapa crua (`acoesDaNegociacao`, fase 1E, decisão 13). */
	acoes: {
		trocar: EstadoDoBotao
		cancelar: EstadoDoBotao
		avisarDesistencia: boolean
		/** Os dois da 1D, no painel do financiamento (B08.4 zq3Jp, B08.5 bLAhK). */
		sinalizarDocumentacao: EstadoDoBotao
		/**
		 * O cliente viu a simulação e aceitou: o processo passa a aguardar a assinatura. Desligado enquanto
		 * falta documento da primeira leva (task 45), com o que falta à vista.
		 */
		aceitarSimulacao: EstadoDoBotao
		registrarContrato: boolean
		/**
		 * Contrato assinado: confirmar a entrega (task 12). Na página, é o "Atualizar etapa" da navbar
		 * (XHcq3); dentro do cliente (B16), sem navbar, vira botão na barra da aba.
		 */
		registrarEntrega?: boolean
		/**
		 * A C04 pelo corretor (task 66, decisão 8 de 29/09): o processo admite simulação nova. Vem da API
		 * (`acoes` da leitura), e não da etapa: é a regra do `RegistrarSimulacao`.
		 */
		cadastrarSimulacao?: boolean
		/** O formulário que o correspondente liberou, para imprimir e levar ao cliente (task 03). Da API. */
		baixarFormulario?: boolean
		/** A entrevista da renda informal feita (task 03). Da API, pela renda do cliente. */
		registrarEntrevista?: boolean
		/**
		 * O formulário assinado, com o PDF (task 88). Da API: com o formulário liberado, até alguém (ele ou
		 * o correspondente) registrar o assinado.
		 */
		registrarAssinado?: boolean
	}
	/** "Não está em conformidade" passado a ele pelo correspondente, ainda sem correção. */
	inconformidade?: { subtitulo: string; texto: string } | null
	aoAceitarSimulacao?: () => void
	/** Baixa o formulário liberado (task 03); `baixandoFormulario` gira o botão. */
	aoBaixarFormulario?: () => void
	baixandoFormulario?: boolean
	aoRegistrarEntrevista?: () => void
	/**
	 * O PDF assinado escolhido no seletor do navegador (task 88). Sem ele, o botão não aparece: a tela
	 * não oferece o que não sabe fazer.
	 */
	aoEnviarAssinado?: (arquivo: File) => void
	/** Abre a C04 do processo, na navbar do corretor. */
	aoCadastrarSimulacao?: () => void
	/**
	 * "Registrar análise de crédito" (task 65): só o Gerente, na D05 em leitura, e só quando a API
	 * oferece (`acoes` da A06). É a única escrita que a visão dele tem aqui.
	 */
	aoRegistrarCredito?: () => void
	aoMarcarCorrigido?: () => void
	/** A dica do botão desligado: há pedido antigo esperando o administrador. */
	dicaDesligado?: string
	/** Completo, para o WhatsApp; sem ele, não há botão. */
	telefone: string | null
	aoTrocarAba?: (aba: AbaDaNegociacao) => void
	aoTrocar?: () => void
	aoCancelar?: () => void
	aoAvisarDesistencia?: () => void
	/** O último aviso de desistência (task 44): a nota abaixo do cabeçalho e o "Avisar de novo". */
	desistenciaAvisada?: DesistenciaAvisada | null
	aoSinalizarDocumentacao?: () => void
	/** Os documentos obrigatórios que faltam (nomes). Com algum faltando, o painel leva a anexá-los. */
	documentosQueFaltam?: readonly string[]
	aoAnexarDocumentos?: () => void
	aoRegistrarContrato?: () => void
	/** Uma ação do financiamento no ar: os dois botões desligam. */
	enviandoFinanciamento?: boolean
	/** Qual das ações do financiamento está em andamento: o botão dela gira, os outros esperam. */
	financiamentoEmCurso?: 'aceite' | 'contrato' | 'sinalizacao' | 'correcao' | 'entrevista' | 'assinado' | null
	/**
	 * O PDF da simulação vigente, quando ela tem um (spec da simulação por PDF, §5): "Ver PDF" abre
	 * numa aba e "Baixar PDF" salva. Sem finalidade e sem carimbo — não é o C07.
	 */
	pdfDaSimulacao?: { aoVer?: () => void; aoBaixar?: () => void; abrindo?: boolean }
	/**
	 * O print que o correspondente anexou à análise de crédito (task 96), quando ela tem um: baixa direto,
	 * sem finalidade e sem carimbo, como o formulário. No mesmo bloco do PDF da simulação: os arquivos do
	 * processo ficam juntos, e o painel largo da aba Financiamento não ganha mais uma linha de ação.
	 */
	printDaAnalise?: { aoBaixar?: () => void; baixando?: boolean }
	/** O erro de uma ação da tela, no aviso flutuante (`mensagemDoErro`). */
	erro?: string
	aoAnexar?: () => void
	/** O diálogo aberto, desenhado por cima da tela (TEUzt, wJ9yy, dpig6). */
	dialogo?: ReactNode
	/** O aviso de sucesso de uma ação (`AvisoFlutuante`), no mesmo lugar do erro. */
	aviso?: ReactNode
	/** Abre o "Confirmar entrega do imóvel"; na página, o mesmo que o `aoAtualizarEtapa`. */
	aoRegistrarEntrega?: () => void
	/** Pendente em CONTRATO_ASSINADO; fora dele, desabilitado (a etapa avança pelo financiamento). */
	aoAtualizarEtapa?: () => void
	/**
	 * "Adicionar etapa" no painel da linha do tempo (task 67): uma anotação entre as etapas oficiais.
	 * Sem ele (Gerente, negociação encerrada, API de antes da task), o painel não oferece a ação.
	 */
	aoAdicionarEtapa?: () => void
	/**
	 * A dica do botão desligado, quando a etapa não é a de contrato assinado. Nas etapas anteriores
	 * é "a etapa avança pelo financiamento"; nas de fim (imóvel entregue, cancelada), esse texto é
	 * falso — o `Conectada` manda o texto certo para cada uma.
	 */
	dicaDaEtapa?: string
	/** O corpo das abas além de Jornada e Financiamento: Documentos, Visitas e Histórico. */
	conteudoDaAba?: ReactNode
	/**
	 * O número ao lado de Documentos e Visitas, como no pen (P8i5D); o Histórico vai sem número. Sem
	 * ele (leitura a caminho), só o nome.
	 */
	contagem?: Partial<Record<AbaDaNegociacao, number>>
	/** Dentro da aba Negociação do cliente (B16): sem moldura, cabeçalho nem abas próprias. */
	embutido?: boolean
	/** Embutido na aba Financiamento do cliente: só o bloco do financiamento, sem a barra da unidade. */
	soFinanciamento?: boolean
	/**
	 * As abas Negociação e Financiamento do cliente na visão do Gerente (D05): ele vê, não opera (decisão
	 * 11 do Hub sem admin). Saem os botões da barra e os das pendências; o PDF da simulação fica, que
	 * abrir é leitura. Os do financiamento saem por `acoes`, que o `Conectada` manda desligadas.
	 */
	somenteLeitura?: boolean
}

const ABAS: { id: AbaDaNegociacao; rotulo: string }[] = [
	{ id: 'JORNADA', rotulo: 'Jornada' },
	{ id: 'DOCUMENTOS', rotulo: 'Documentos' },
	{ id: 'FINANCIAMENTO', rotulo: 'Financiamento' },
	{ id: 'VISITAS', rotulo: 'Visitas' },
	{ id: 'HISTORICO', rotulo: 'Histórico' },
]

/**
 * "Enviar formulário assinado" (task 88, reunião de 08/10): abre o seletor de PDF do navegador, e o
 * arquivo escolhido vai para quem sobe e registra o marco. Componente próprio para cada botão ter o seu
 * seletor, como o "Liberar formulário" da C02.
 */
function EnviarAssinado(props: {
	desabilitado?: boolean
	carregando?: boolean
	aoEscolher: (arquivo: File) => void
}) {
	const seletor = useRef<HTMLInputElement>(null)
	return (
		<>
			<Botao
				variante="primario"
				icone={FileUp}
				desabilitado={props.desabilitado}
				carregando={props.carregando}
				aoClicar={() => seletor.current?.click()}
			>
				Enviar formulário assinado
			</Botao>
			<input
				ref={seletor}
				type="file"
				accept="application/pdf,.pdf"
				hidden
				aria-hidden="true"
				tabIndex={-1}
				onChange={e => {
					const arquivo = e.currentTarget.files?.[0]
					// o mesmo arquivo de novo também dispara: o valor sai a cada escolha
					e.currentTarget.value = ''
					if (arquivo) props.aoEscolher(arquivo)
				}}
			/>
		</>
	)
}

/** B08 · Corretor — negociação (P8i5D; em contrato assinado, XHcq3). */
export function NegociacaoDoCorretor(props: NegociacaoDoCorretorProps) {
	// só junto do botão de avisar: a nota diz o que o botão já fez
	const textoDoAviso =
		props.acoes.avisarDesistencia && !props.somenteLeitura
			? notaDaDesistencia(props.desistenciaAvisada)
			: null
	const jaAvisou = textoDoAviso ? (
		<Nota tom="warn" icone={TriangleAlert}>
			{textoDoAviso}
		</Nota>
	) : null
	const botoes = props.somenteLeitura ? null : (
		<>
			{/* Na aba do cliente (B16), o WhatsApp mora no cabeçalho do cliente, não aqui. */}
			{props.embutido ? null : <BotaoWhatsApp telefone={props.telefone} />}
			{props.acoes.trocar === 'oculto' ? null : (
				<Botao
					variante="secundario"
					icone={Repeat}
					desabilitado={props.acoes.trocar === 'desligado'}
					dica={props.acoes.trocar === 'desligado' ? props.dicaDesligado : undefined}
					aoClicar={props.aoTrocar}
				>
					Trocar unidade
				</Botao>
			)}
			{props.acoes.cancelar === 'oculto' ? null : (
				<Botao
					variante="secundario"
					icone={CircleX}
					desabilitado={props.acoes.cancelar === 'desligado'}
					dica={props.acoes.cancelar === 'desligado' ? props.dicaDesligado : undefined}
					aoClicar={props.aoCancelar}
				>
					Cancelar negociação
				</Botao>
			)}
			{props.acoes.avisarDesistencia ? (
				<Botao variante="secundario" icone={TriangleAlert} aoClicar={props.aoAvisarDesistencia}>
					{rotuloDoAvisar(props.desistenciaAvisada)}
				</Botao>
			) : null}
			{/* Na página, a entrega é o "Atualizar etapa" da navbar; na aba do cliente não há navbar. */}
			{props.embutido && props.acoes.registrarEntrega ? (
				<Botao variante="primario" icone={KeyRound} aoClicar={props.aoRegistrarEntrega}>
					Registrar entrega
				</Botao>
			) : null}
		</>
	)
	/**
	 * A sinalização da documentação: sem processo, é como ele nasce; com o processo encerrado pelo
	 * crédito não aprovado (task 65), é como nasce um novo (review da #185). Com documento faltando,
	 * leva a anexá-lo antes.
	 */
	const recomeco = Boolean(props.financiamento)
	/** Task 45: por que o aceite está desligado, no `title` e à vista (no celular não há `title`). */
	const dicaDoAceite = props.documentosQueFaltam?.length
		? `Falta anexar: ${listaPorExtenso(props.documentosQueFaltam)}. O aceite espera a documentação completa.`
		: undefined
	const sinalizacao = props.documentosQueFaltam?.length ? (
		<div className="dwhub-pendencia" data-continua={recomeco || undefined}>
			<p>
				{recomeco ? 'Para abrir um processo novo' : 'Para o processo nascer com um correspondente'}, anexe
				primeiro: {listaPorExtenso(props.documentosQueFaltam)}.
			</p>
			<Botao variante="primario" icone={Paperclip} aoClicar={props.aoAnexarDocumentos}>
				Anexar documentos
			</Botao>
		</div>
	) : (
		<div className="dwhub-pendencia" data-continua={recomeco || undefined}>
			<p>
				{recomeco
					? 'Este processo foi encerrado. Com a documentação em dia, sinalize de novo, e um processo novo nasce com um correspondente atribuído.'
					: 'A documentação obrigatória já está anexada? Sinalize, e o processo nasce com um correspondente atribuído.'}
			</p>
			<Botao
				variante="primario"
				icone={FileCheck}
				desabilitado={props.acoes.sinalizarDocumentacao === 'desligado' || props.enviandoFinanciamento}
				carregando={props.financiamentoEmCurso === 'sinalizacao'}
				aoClicar={props.aoSinalizarDocumentacao}
			>
				Documentação anexada
			</Botao>
		</div>
	)
	/**
	 * O que o correspondente registrou e o que o corretor faz com isso: a lateral da Jornada e, sozinho,
	 * a aba Financiamento (teste de 28/09: a simulação estava só na lateral da Negociação). Na aba, a
	 * coluna leva `data-financiamento-largo`: sem ela, o painel de 400 esticava na largura toda (task 90).
	 */
	const financiamento = (
		<>
			<Painel titulo="Financiamento" subtitulo="O que o correspondente registrou">
				{props.financiamento ? (
					<>
						<ListaDados dados={props.financiamento} />
						{props.whatsappDoCorrespondente ? (
							<div className="dwhub-pendencia" data-continua>
								<BotaoWhatsApp
									telefone={props.whatsappDoCorrespondente.telefone}
									rotulo="WhatsApp do correspondente"
									de={props.whatsappDoCorrespondente.nome ?? undefined}
								/>
							</div>
						) : null}
						{props.pdfDaSimulacao || props.printDaAnalise ? (
							<div className="dwhub-pendencia" data-continua>
								{props.pdfDaSimulacao ? (
									<>
										<Botao
											variante="secundario"
											icone={Eye}
											desabilitado={props.pdfDaSimulacao.abrindo}
											aoClicar={props.pdfDaSimulacao.aoVer}
										>
											Ver PDF
										</Botao>
										<Botao
											variante="secundario"
											icone={Download}
											desabilitado={props.pdfDaSimulacao.abrindo}
											aoClicar={props.pdfDaSimulacao.aoBaixar}
										>
											Baixar PDF
										</Botao>
									</>
								) : null}
								{props.printDaAnalise ? (
									<Botao
										variante="secundario"
										icone={Download}
										carregando={props.printDaAnalise.baixando}
										aoClicar={props.printDaAnalise.aoBaixar}
									>
										Baixar print da análise
									</Botao>
								) : null}
							</div>
						) : null}
						{props.aoRegistrarCredito ? (
							<div className="dwhub-pendencia" data-continua>
								<Botao variante="primario" icone={BadgeCheck} aoClicar={props.aoRegistrarCredito}>
									Registrar análise de crédito
								</Botao>
							</div>
						) : null}
						{props.acoes.cadastrarSimulacao && !props.somenteLeitura ? (
							<div className="dwhub-pendencia" data-continua>
								<Botao
									// com o aceite na tela, o primário é o aceite: simular de novo é o desvio
									variante={props.acoes.aceitarSimulacao !== 'oculto' ? 'secundario' : 'primario'}
									icone={FilePlus}
									desabilitado={props.enviandoFinanciamento}
									aoClicar={props.aoCadastrarSimulacao}
								>
									Cadastrar simulação
								</Botao>
							</div>
						) : null}
						{props.acoes.aceitarSimulacao === 'desligado' && props.documentosQueFaltam?.length ? (
							<div className="dwhub-pendencia" data-continua>
								<p>{dicaDoAceite}</p>
								{props.aoAnexarDocumentos && !props.somenteLeitura ? (
									<Botao variante="primario" icone={Paperclip} aoClicar={props.aoAnexarDocumentos}>
										Anexar documentos
									</Botao>
								) : null}
							</div>
						) : null}
						{props.acoes.aceitarSimulacao !== 'oculto' ? (
							<div className="dwhub-pendencia" data-continua>
								<Botao
									variante={props.acoes.aceitarSimulacao === 'desligado' ? 'secundario' : 'primario'}
									icone={Stamp}
									desabilitado={props.acoes.aceitarSimulacao === 'desligado' || props.enviandoFinanciamento}
									dica={props.acoes.aceitarSimulacao === 'desligado' ? dicaDoAceite : undefined}
									carregando={props.financiamentoEmCurso === 'aceite'}
									aoClicar={props.aoAceitarSimulacao}
								>
									Cliente aceitou a simulação
								</Botao>
							</div>
						) : null}
						{props.acoes.baixarFormulario && props.aoBaixarFormulario ? (
							<div className="dwhub-pendencia" data-continua>
								<Botao
									variante="secundario"
									icone={Download}
									carregando={props.baixandoFormulario}
									aoClicar={props.aoBaixarFormulario}
								>
									Baixar formulário para assinar
								</Botao>
							</div>
						) : null}
						{props.acoes.registrarEntrevista && !props.somenteLeitura ? (
							<div className="dwhub-pendencia" data-continua>
								<Botao
									variante="primario"
									icone={MessageSquareText}
									desabilitado={props.enviandoFinanciamento}
									carregando={props.financiamentoEmCurso === 'entrevista'}
									aoClicar={props.aoRegistrarEntrevista}
								>
									Entrevista da renda informal feita
								</Botao>
							</div>
						) : null}
						{props.acoes.registrarAssinado && props.aoEnviarAssinado && !props.somenteLeitura ? (
							<div className="dwhub-pendencia" data-continua>
								<EnviarAssinado
									desabilitado={props.enviandoFinanciamento}
									carregando={props.financiamentoEmCurso === 'assinado'}
									aoEscolher={props.aoEnviarAssinado}
								/>
							</div>
						) : null}
						{props.acoes.registrarContrato ? (
							<div className="dwhub-pendencia" data-continua>
								<Botao
									variante="primario"
									icone={Stamp}
									desabilitado={props.enviandoFinanciamento}
									carregando={props.financiamentoEmCurso === 'contrato'}
									aoClicar={props.aoRegistrarContrato}
								>
									Registrar contrato assinado
								</Botao>
							</div>
						) : null}
						{/* o processo encerrado sem o fim do financiamento (crédito não aprovado) recomeça daqui */}
						{props.acoes.sinalizarDocumentacao !== 'oculto' && !props.somenteLeitura ? sinalizacao : null}
					</>
				) : props.acoes.sinalizarDocumentacao === 'oculto' ? (
					<p className="dwhub-estado" role="status">
						{props.semProcesso ?? 'O correspondente ainda não abriu o processo de financiamento.'}
					</p>
				) : (
					sinalizacao
				)}
			</Painel>
			{props.financeiro ? (
				<PainelDoFinanceiro
					financeiro={props.financeiro.lido}
					acao={props.somenteLeitura ? props.financeiro.acao : undefined}
				/>
			) : null}
			{props.inconformidade ? (
				<Painel titulo="Não está em conformidade" subtitulo={props.inconformidade.subtitulo}>
					<div className="dwhub-pendencia">
						<p>{props.inconformidade.texto}</p>
						{props.somenteLeitura ? null : (
							<Botao
								variante="primario"
								icone={FileCheck}
								desabilitado={props.enviandoFinanciamento}
								carregando={props.financiamentoEmCurso === 'correcao'}
								aoClicar={props.aoMarcarCorrigido}
							>
								Corrigido
							</Botao>
						)}
					</div>
				</Painel>
			) : null}
			{props.pendencia ? (
				<Painel
					titulo={props.somenteLeitura ? 'Pendência com o corretor' : 'Pendência com você'}
					subtitulo={props.pendencia.subtitulo}
				>
					<div className="dwhub-pendencia">
						<p>{props.pendencia.texto}</p>
						{props.somenteLeitura ? null : (
							<Botao variante="primario" icone={Paperclip} aoClicar={props.aoAnexar}>
								Anexar documento
							</Botao>
						)}
					</div>
				</Painel>
			) : null}
		</>
	)
	const jornada = (
		<Colunas larguraLateral={400} lateral={financiamento}>
			<Painel
				titulo="Etapa comercial"
				subtitulo={
					props.somenteLeitura
						? 'O corretor atualiza o lado comercial · o banco é com o correspondente'
						: 'Você atualiza o lado comercial · o banco é com o correspondente'
				}
				acao={
					props.aoAdicionarEtapa && !props.somenteLeitura
						? { rotulo: 'Adicionar etapa', aoClicar: props.aoAdicionarEtapa }
						: undefined
				}
			>
				<LinhaDoTempo passos={props.passos} />
			</Painel>
		</Colunas>
	)
	const avisos = (
		<>
			<AnimatePresence>{props.dialogo}</AnimatePresence>
			{props.aviso}
			{props.erro ? (
				<p className="dwhub-erro dwhub-erro-flutuante" role="alert">
					{props.erro}
				</p>
			) : null}
		</>
	)
	/**
	 * Dentro da aba Negociação do cliente (B16, teste de 28/09): a negociação do corretor mora no
	 * cliente. Sem moldura, sem cabeçalho de entidade nem abas próprias — a unidade e os botões numa
	 * barra, e o corpo da jornada com o financiamento.
	 */
	if (props.embutido && props.soFinanciamento)
		return (
			<>
				<div className="dwhub-coluna" data-financiamento-largo>
					{financiamento}
				</div>
				{avisos}
			</>
		)
	if (props.embutido)
		return (
			<>
				<div className="dwhub-barra-da-aba">
					<span>{props.dados}</span>
					{botoes ? <div className="dwhub-barra-da-aba-acoes">{botoes}</div> : null}
				</div>
				{jaAvisou}
				{jornada}
				{avisos}
			</>
		)
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_CORRETOR,
				ativa: 'clientes',
				iniciais: props.iniciais,
				acao: props.aoAtualizarEtapa
					? { rotulo: 'Atualizar etapa', icone: CircleArrowRight, aoClicar: props.aoAtualizarEtapa }
					: {
							rotulo: 'Atualizar etapa',
							icone: CircleArrowRight,
							desabilitado: true,
							dica: props.dicaDaEtapa ?? 'A etapa avança pelo financiamento',
						},
			}}
		>
			<CabecalhoEntidade
				iniciais={props.cliente.iniciais}
				nome={props.cliente.nome}
				selo={<Selo tom={props.etapa.tom}>{props.etapa.rotulo}</Selo>}
				dados={props.dados}
			>
				{botoes}
			</CabecalhoEntidade>
			{jaAvisou}
			<Abas
				ativa={props.abaAtiva}
				aoTrocar={aba => props.aoTrocarAba?.(aba as AbaDaNegociacao)}
				abas={ABAS.map(aba => ({ ...aba, contagem: props.contagem?.[aba.id] }))}
			/>
			<EntraAoTrocar chave={props.abaAtiva}>
				{props.abaAtiva === 'JORNADA' ? (
					jornada
				) : props.abaAtiva === 'FINANCIAMENTO' ? (
					<div className="dwhub-coluna" data-financiamento-largo>
						{financiamento}
					</div>
				) : (
					props.conteudoDaAba
				)}
			</EntraAoTrocar>
			{avisos}
		</TelaHub>
	)
}
