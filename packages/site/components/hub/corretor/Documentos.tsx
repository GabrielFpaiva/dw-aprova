import {
	ClockFading,
	Download,
	Eye,
	FileCheck,
	FileClock,
	FilePlus,
	FileText,
	FileX,
	Info,
	Lock,
	type LucideIcon,
	Paperclip,
	ShieldCheck,
	Upload,
	Users,
	Wallet,
} from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import type { EventoDoHistorico, GrupoDoHistorico } from '@/lib/hub/historicoDosDocumentos'
import { AvisoFlutuante, ErroFlutuante } from '../AvisoFlutuante'
import { Botao } from '../Botao'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Cabecalho } from '../Cabecalho'
import { Campo } from '../Campo'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Colunas } from '../Colunas'
import { Dialogo } from '../Dialogo'
import { Historico } from '../Historico'
import { LinkDeAcao } from '../LinkDeAcao'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'
import { NAVBAR_DO_CORRETOR } from './conectadas/navbar'

/** O que a linha do checklist diz sobre um tipo exigido. */
export type SituacaoNaChecklist = 'APROVADO' | 'EM_REVISAO' | 'CORRIGIR' | 'PENDENTE' | 'SEM_ACESSO'

const SITUACAO: Record<
	SituacaoNaChecklist,
	{ rotulo: string; tom: TomSelo; icone: LucideIcon; iconeTom: 'green' | 'warn' | 'danger' | 'neutro' }
> = {
	APROVADO: { rotulo: 'Aprovado', tom: 'green', icone: FileCheck, iconeTom: 'green' },
	EM_REVISAO: { rotulo: 'Em revisão', tom: 'warn', icone: FileClock, iconeTom: 'warn' },
	CORRIGIR: { rotulo: 'Corrigir', tom: 'danger', icone: FileX, iconeTom: 'danger' },
	PENDENTE: { rotulo: 'Pendente', tom: 'neutro', icone: FileClock, iconeTom: 'neutro' },
	SEM_ACESSO: { rotulo: 'Acesso encerrado', tom: 'neutro', icone: Lock, iconeTom: 'neutro' },
}

export interface DocumentoNaChecklist {
	/** Única por linha: duas vagas do mesmo tipo (dois contracheques) não podem dividir a chave. */
	chave: string
	tipo: string
	/** "Documento de identidade (RG, CPF ou carteira de motorista)" */
	nome: string
	/** "Enviado no app · aprovado por Rodrigo Caldas em 14/08" */
	detalhe: string
	situacao: SituacaoNaChecklist
	/** "Abrir", "Anexar" ou "Pedir ao admin"; sem ela, a linha não tem ação (a do Gerente, sem documento). */
	acao?: string
	/** Com ela, a ação da linha vem desabilitada com esta dica — hoje só "Pedir ao admin" sem negociação. */
	dica?: string
	/** A segunda ação da linha, ao lado da primeira: hoje só o "Cancelar pedido" do personalizado (task 97). */
	acaoSecundaria?: string
}

/**
 * O modal de anexo aberto. Da linha, o tipo vem fixo; da navbar (ou do próximo passo do cliente), o
 * corretor escolhe entre os tipos que aceitam anexo agora — com um só, ele já vem escolhido.
 */
export interface AnexoAberto {
	/** O tipo que vem da linha, só leitura. */
	fixo: { valor: string; nome: string } | null
	/** Os tipos que aceitam anexo agora, para escolher quando não vem da linha. */
	tipos: { valor: string; rotulo: string }[]
	/** O tipo escolhido (o fixo, ou o que o corretor escolheu). */
	escolhido: string | null
	/** A nota do pé do modal (`notaDoAnexo`): só promete aviso ao correspondente quando há um. */
	nota: string
}

export interface DocumentosDoClienteProps {
	iniciais: string
	cliente: string
	/** "Primeira leva anexada · 7 de 9 aprovados pelo correspondente" (`resumoDaB09`) */
	resumo: string
	/** "Acesso ativo enquanto a negociação estiver aberta" */
	prazo: string
	/** O tamanho máximo por arquivo que vale agora (G05), em MB: "até N MB" na área de envio. */
	limiteDeArquivoMb: number
	/** Completo, para o WhatsApp do cabeçalho; sem ele, não há botão. */
	telefone: string | null
	documentos: DocumentoNaChecklist[]
	/** O modal de anexo aberto; `null` fechado. */
	anexo: AnexoAberto | null
	/** O arquivo já escolhido; null enquanto não há. */
	arquivo: string | null
	anexando?: boolean
	/**
	 * Por que não dá para anexar agora (sem negociação ativa, ou nenhum tipo aceita anexo): o
	 * "Anexar documento" da navbar desliga com esta dica e o modal não abre.
	 */
	dicaDoAnexar?: string
	erro?: string
	/** O aviso de sucesso depois de anexar, embaixo da tela. */
	aviso?: { texto: string; chave: number } | null
	/** Recebe a chave da linha, não o tipo: o tipo repete quando a leva pede dois do mesmo. */
	aoAgir?: (chave: string, acao: string) => void
	/** Abre o modal para escolher o tipo (a navbar); o "Anexar" da linha vem por `aoAgir`. */
	aoAbrirAnexo?: () => void
	aoEscolherTipo?: (tipo: string) => void
	aoFecharAnexo?: () => void
	aoEscolherArquivo?: (arquivo: File) => void
	aoAnexar?: () => void
	aoSumirAviso?: () => void
	/** A linha com a ação em andamento ("Pedir acesso ao Gerente"): o link dela gira. */
	ocupada?: string | null
	/** O erro de uma ação da linha, no aviso flutuante. */
	erroDaLinha?: string
	/**
	 * O "Documento fora da lista" (task 89): pedir ou anexar um documento que a lista padrão não tem. Sem
	 * a prop (sem negociação ativa), o botão não aparece.
	 */
	aoPedirOutro?: () => void
	/**
	 * A renda do cliente, que decide se a primeira leva pede contracheque: `rotulo` nulo enquanto
	 * ninguém declarou (a sinalização recusa assim). Sem a prop, o painel não aparece.
	 */
	/** `leva`: o que a renda declarada muda na primeira leva (`textoDaPrimeiraLeva`). */
	renda?: { rotulo: string | null; leva?: string; aoDeclarar?: () => void }
	/**
	 * O estado civil do cliente, que decide a certidão da segunda leva (task 105): `rotulo` nulo enquanto
	 * ninguém declarou (o envio ao banco recusa assim), e `leva` é o `textoDaCertidao` da vaga. Sem a prop, o
	 * painel não aparece: as stories com `parameters.fidelity` não o passam até o nó existir no pen.
	 */
	estadoCivil?: { rotulo: string | null; leva?: string; aoDeclarar?: () => void }
	/**
	 * Dentro da aba Documentos do cliente (B16, teste de 28/09): sem a moldura de página nem o
	 * cabeçalho, que a tela do cliente já tem.
	 */
	embutido?: boolean
	/**
	 * A aba Documentos do cliente na visão do Gerente (D05): ele vê, não opera (decisão 11 do Hub sem
	 * admin). Sai tudo o que escreve — anexar, pedir acesso, declarar renda — e o WhatsApp e a regra
	 * de prazo, que são do corretor. Abrir o documento fica: é leitura.
	 */
	somenteLeitura?: boolean
	/**
	 * O "Ver histórico" (task 14): aberto, o painel troca a lista pela linha do tempo dos documentos
	 * (`montarHistoricoDosDocumentos`), como a B05 alterna ativos e encerrados. `grupos` nulo enquanto
	 * a leitura não chega. Sem a prop, o painel não oferece o histórico.
	 */
	historico?: {
		aberto: boolean
		grupos: GrupoDoHistorico[] | null
		erro?: string
		/**
		 * Quantos documentos do cliente estão fora do alcance de quem lê (negociação encerrada com o
		 * prazo vencido, ou de outro corretor): a B09 lista essas linhas, o histórico não conta nada deles.
		 */
		foraDoAlcance?: number
		aoAlternar: () => void
	}
}

const SUBTITULO_DO_GERENTE =
	'O que o cliente mandou no app e a equipe anexou · anexe enquanto a negociação está aberta'

const SUBTITULO = 'Depois do início da negociação, o cliente manda por WhatsApp e você anexa aqui'

/** B09 · Corretor — documentos do cliente (UpAcZ). */
export function DocumentosDoCliente(props: DocumentosDoClienteProps) {
	// Na aba do cliente, a moldura e o cabeçalho saem. O WhatsApp também: ele mora no cabeçalho do
	// cliente (B16), à mão em todas as abas.
	if (props.embutido)
		return (
			<>
				<div className="dwhub-barra-da-aba">
					<span>{props.somenteLeitura ? SUBTITULO_DO_GERENTE : SUBTITULO}</span>
				</div>
				<CorpoDosDocumentos {...props} />
			</>
		)
	return (
		<TelaHub
			navbar={{
				...NAVBAR_DO_CORRETOR,
				ativa: 'clientes',
				iniciais: props.iniciais,
				acao: props.dicaDoAnexar
					? { rotulo: 'Anexar documento', icone: Paperclip, desabilitado: true, dica: props.dicaDoAnexar }
					: { rotulo: 'Anexar documento', icone: Paperclip, aoClicar: () => props.aoAbrirAnexo?.() },
			}}
		>
			<Cabecalho titulo={`Documentos de ${props.cliente}`} subtitulo={SUBTITULO}>
				<BotaoWhatsApp telefone={props.telefone} />
			</Cabecalho>
			<CorpoDosDocumentos {...props} />
		</TelaHub>
	)
}

/**
 * A regra de acesso, a lista e a renda: o corpo da B09, igual na página e dentro da aba. O anexo é um
 * modal (`AnexarDocumento`); a coluna lateral fica só para a renda, quando ela vem.
 */
function CorpoDosDocumentos(props: DocumentosDoClienteProps) {
	return (
		<>
			{props.somenteLeitura ? null : (
				<p className="dwhub-regra">
					<ClockFading size={19} />
					<span>
						Você vê estes documentos enquanto a negociação estiver aberta. Depois que ela for concluída ou
						cancelada, o acesso vai até a data ao lado — depois disso, só o Gerente autoriza.
					</span>
					<span className="dwhub-regra-prazo">{props.prazo}</span>
				</p>
			)}
			{props.renda ? (
				<Colunas
					larguraLateral={440}
					lateral={
						<>
							<PainelDaRenda {...props.renda} somenteLeitura={props.somenteLeitura} />
							{props.estadoCivil ? (
								<PainelDoEstadoCivil {...props.estadoCivil} somenteLeitura={props.somenteLeitura} />
							) : null}
						</>
					}
				>
					<ListaDeDocumentos {...props} />
				</Colunas>
			) : (
				<ListaDeDocumentos {...props} />
			)}
			<AnimatePresence>
				{props.anexo ? <AnexarDocumento {...props} anexo={props.anexo} /> : null}
			</AnimatePresence>
			<ErroFlutuante texto={props.erroDaLinha} />
			<AvisoFlutuante
				texto={props.aviso?.texto ?? null}
				chave={props.aviso?.chave}
				aoSumir={props.aoSumirAviso ?? semAviso}
			/>
		</>
	)
}

/** O checklist: uma linha por vaga da leva, com a ação da linha. Ou, aberto, o histórico. */
function ListaDeDocumentos(props: DocumentosDoClienteProps) {
	const historico = props.historico
	if (historico?.aberto)
		return (
			<Painel
				titulo="Histórico dos documentos"
				subtitulo="Quem anexou, revisou e abriu cada documento, e quando"
				acao={{ rotulo: 'Ver documentos', aoClicar: historico.aoAlternar }}
			>
				<HistoricoDosDocumentos {...historico} />
			</Painel>
		)
	return (
		<Painel
			titulo="Documentos do processo"
			subtitulo={props.resumo}
			acao={historico ? { rotulo: 'Ver histórico', aoClicar: historico.aoAlternar } : undefined}
		>
			<div className="dwhub-lista">
				{props.documentos.map(doc => {
					const s = SITUACAO[doc.situacao]
					const acao = doc.acao
					return (
						<div
							key={doc.chave}
							className="dwhub-linha-documento"
							data-sem-acesso={doc.situacao === 'SEM_ACESSO' || undefined}
						>
							<span className="dwhub-icone-tonal" data-tom={s.iconeTom} data-tamanho="36">
								<s.icone size={18} />
							</span>
							<span className="dwhub-linha-interesse-copy">
								<strong>{doc.nome}</strong>
								<span>{doc.detalhe}</span>
							</span>
							<Selo tom={s.tom}>{s.rotulo}</Selo>
							{!acao ? null : doc.dica ? (
								<Botao variante="secundario" compacto desabilitado dica={doc.dica}>
									{acao}
								</Botao>
							) : (
								<LinkDeAcao
									carregando={props.ocupada === doc.chave}
									aoClicar={() => props.aoAgir?.(doc.chave, acao)}
								>
									{acao}
								</LinkDeAcao>
							)}
							{doc.acaoSecundaria ? (
								<LinkDeAcao
									tom="danger"
									rotulo={`${doc.acaoSecundaria}: ${doc.nome}`}
									aoClicar={() => props.aoAgir?.(doc.chave, doc.acaoSecundaria as string)}
								>
									{doc.acaoSecundaria}
								</LinkDeAcao>
							) : null}
						</div>
					)
				})}
			</div>
			{props.aoPedirOutro ? (
				<div className="dwhub-rodape-da-lista">
					<Botao variante="secundario" compacto icone={FilePlus} aoClicar={props.aoPedirOutro}>
						Pedir ou anexar outro documento
					</Botao>
				</div>
			) : null}
		</Painel>
	)
}

interface DoDeclarado {
	rotulo: string | null
	leva?: string
	aoDeclarar?: () => void
	somenteLeitura?: boolean
}

/**
 * O que o corretor declara do cliente e muda as levas (a renda, o estado civil): sem declaração, o aviso
 * e o botão; com ela, o que foi declarado, o que muda na leva e o "Trocar". Na visão do Gerente, só o
 * que foi declarado: quem declara é o corretor.
 */
function PainelDeclarado(
	props: DoDeclarado & {
		titulo: string
		naoDeclarado: string
		semDeclaracao: string
		semDeclaracaoDoGerente: string
		troque: string
		declarar: string
		icone: LucideIcon
	},
) {
	if (props.somenteLeitura)
		return (
			<Painel titulo={props.titulo} subtitulo={props.rotulo ?? props.naoDeclarado}>
				<div className="dwhub-pendencia">
					<p>{props.rotulo ? props.leva : props.semDeclaracaoDoGerente}</p>
				</div>
			</Painel>
		)
	return (
		<Painel titulo={props.titulo} subtitulo={props.rotulo ?? props.naoDeclarado}>
			<div className="dwhub-pendencia">
				<p>{props.rotulo ? `${props.leva ?? ''} ${props.troque}`.trim() : props.semDeclaracao}</p>
				<Botao
					variante={props.rotulo ? 'secundario' : 'primario'}
					icone={props.icone}
					aoClicar={props.aoDeclarar}
				>
					{props.rotulo ? 'Trocar' : props.declarar}
				</Botao>
			</div>
		</Painel>
	)
}

function PainelDaRenda(props: DoDeclarado) {
	return (
		<PainelDeclarado
			{...props}
			titulo="Renda do cliente"
			naoDeclarado="Ainda não declarada"
			semDeclaracao="A primeira leva depende da renda: sem ela, a documentação anexada não pode ser sinalizada."
			semDeclaracaoDoGerente="O corretor ainda não declarou a renda: sem ela, a documentação anexada não pode ser sinalizada."
			troque="Troque se a renda do cliente mudou."
			declarar="Declarar renda"
			icone={Wallet}
		/>
	)
}

/** Task 105: o estado civil decide a certidão da segunda leva, e o envio ao banco recusa sem ele. */
function PainelDoEstadoCivil(props: DoDeclarado) {
	return (
		<PainelDeclarado
			{...props}
			titulo="Estado civil do cliente"
			naoDeclarado="Ainda não declarado"
			semDeclaracao="A segunda leva pede a certidão do estado civil: declare para o Hub saber qual."
			semDeclaracaoDoGerente="O corretor ainda não declarou o estado civil: sem ele, o envio ao banco não sai."
			troque="Troque se o estado civil do cliente mudou."
			declarar="Declarar estado civil"
			icone={Users}
		/>
	)
}

const semAviso = () => {}

/** Abrir e baixar ganham a marca deles; o resto fica com a do tom (`Historico`). */
const MARCA_DO_EVENTO: Partial<Record<EventoDoHistorico, LucideIcon>> = { ABERTO: Eye, BAIXADO: Download }

/** Um bloco por vaga, com o nome do tipo e a linha do tempo dela (A16 · Histórico). */
function HistoricoDosDocumentos(props: {
	grupos: GrupoDoHistorico[] | null
	erro?: string
	foraDoAlcance?: number
}) {
	if (props.erro)
		return (
			<p className="dwhub-vazio" role="alert">
				{props.erro}
			</p>
		)
	if (!props.grupos)
		return (
			<p className="dwhub-vazio" aria-busy="true">
				Carregando o histórico…
			</p>
		)
	/**
	 * A B09 lista os documentos fora do alcance ("Pedir acesso ao Gerente", "de outra negociação"), e o
	 * histórico não conta nada deles: sem dizer, o vazio afirmava "nenhum documento" e os grupos deles
	 * sumiam calados (revisar-pr da #150).
	 */
	const foraDoAlcance = (props.foraDoAlcance ?? 0) > 0
	if (props.grupos.length === 0)
		return (
			<p className="dwhub-vazio">
				{foraDoAlcance
					? 'Os documentos deste cliente são de negociação encerrada ou de outro corretor, e não aparecem no histórico.'
					: 'Nenhum documento anexado ou revisado ainda.'}
			</p>
		)
	return (
		<div className="dwhub-lista">
			{foraDoAlcance ? (
				<Nota icone={Info}>
					Documentos de negociação encerrada ou de outro corretor não aparecem no histórico.
				</Nota>
			) : null}
			{props.grupos.map(grupo => (
				<section key={grupo.chave} className="dwhub-historico-documento" aria-label={grupo.nome}>
					<h3>{grupo.nome}</h3>
					<Historico itens={grupo.itens.map(item => ({ ...item, icone: MARCA_DO_EVENTO[item.evento] }))} />
				</section>
			))}
		</div>
	)
}

/**
 * O formulário de anexo em modal (spec `2026-09-28-b09-anexar-em-modal-design.md`): o mesmo corpo do
 * antigo painel lateral "Anexar novo documento" — área de envio, tipo, a nota do correspondente — e o
 * "Anexar ao processo" como primário do `Dialogo`. Enquanto envia, não fecha.
 */
function AnexarDocumento(props: DocumentosDoClienteProps & { anexo: AnexoAberto }) {
	const { anexo } = props
	return (
		<Dialogo
			topo={112}
			icone={Paperclip}
			tom="navy"
			titulo="Anexar novo documento"
			subtitulo="Arquivo recebido pelo WhatsApp"
			erro={props.erro}
			bloqueado={props.anexando}
			aoCancelar={props.aoFecharAnexo}
			primario={{
				rotulo: props.anexando ? 'Anexando…' : 'Anexar ao processo',
				icone: Paperclip,
				desabilitado: !props.arquivo || !anexo.escolhido || Boolean(props.dicaDoAnexar),
				carregando: props.anexando,
				dica: props.dicaDoAnexar,
				aoClicar: props.aoAnexar,
			}}
		>
			<div className="dwhub-anexo-novo">
				{/*
				 * O "Arraste o arquivo" precisa de quem receba o arquivo: sem `onDrop`, o navegador abria o
				 * PDF solto na aba e o corretor saía do Hub (anexo B, item 27).
				 */}
				<label
					className="dwhub-area-envio"
					data-slot="area-envio"
					onDragOver={e => e.preventDefault()}
					onDrop={e => {
						e.preventDefault()
						const arquivo = e.dataTransfer.files?.[0]
						if (arquivo && !props.anexando) props.aoEscolherArquivo?.(arquivo)
					}}
				>
					<input
						type="file"
						accept=".pdf,.jpg,.jpeg,.png"
						disabled={props.anexando}
						onChange={e => {
							const arquivo = e.target.files?.[0]
							if (arquivo) props.aoEscolherArquivo?.(arquivo)
						}}
					/>
					<Upload size={26} />
					<span>{props.arquivo ?? 'Arraste o arquivo ou clique para escolher'}</span>
					<small>PDF, JPG ou PNG · até {props.limiteDeArquivoMb} MB</small>
				</label>
				{anexo.fixo ? (
					<Campo
						rotulo="Tipo do documento"
						icone={FileText}
						value={anexo.fixo.nome}
						readOnly
						title="O tipo vem da linha em que você clicou"
					/>
				) : (
					<CampoDeEscolha
						rotulo="Tipo do documento"
						icone={FileText}
						opcoes={anexo.tipos}
						vazio={anexo.tipos.length > 1 ? 'Escolha o documento' : undefined}
						value={anexo.escolhido ?? ''}
						disabled={props.anexando}
						onChange={e => props.aoEscolherTipo?.(e.target.value)}
					/>
				)}
				<Nota icone={ShieldCheck}>{anexo.nota}</Nota>
			</div>
		</Dialogo>
	)
}
