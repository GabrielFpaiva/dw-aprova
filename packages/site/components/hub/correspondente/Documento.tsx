import {
	Check,
	Download,
	FileText,
	RotateCcw,
	RotateCw,
	ShieldAlert,
	ShieldCheck,
	Stamp,
	ZoomIn,
	ZoomOut,
} from 'lucide-react'
import { pendente } from '@/lib/hub/pendencias'
import { AreaDeTexto } from '../AreaDeTexto'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Colunas } from '../Colunas'
import { ListaDados } from '../ListaDados'
import { AREAS_DO_CORRESPONDENTE } from '../Navbar'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'

/** `FinalidadeDownload` da API: as três opções da C07. `OUTRO` obriga a descrever. */
export type Finalidade = 'ENVIAR_CAIXA' | 'ANEXAR_EXIGENCIA' | 'OUTRO'

const FINALIDADES: { id: Finalidade; rotulo: string }[] = [
	{ id: 'ENVIAR_CAIXA', rotulo: 'Enviar à Caixa Econômica Federal' },
	{ id: 'ANEXAR_EXIGENCIA', rotulo: 'Anexar a exigência respondida' },
	{ id: 'OUTRO', rotulo: 'Outro motivo (descrever)' },
]

export interface DocumentoProps {
	iniciais: string
	perfilHref?: string
	/** O rótulo desse destino no menu do avatar; viaja junto com o href. */
	perfilRotulo?: string
	/** "Comprovante de residência" */
	titulo: string
	/** "Ana Paula Santos · anexado por Marina Souza em 20/08 · 1,4 MB" */
	subtitulo: string
	nomeArquivo: string
	dados: { rotulo: string; valor: string }[]
	/** Só documento aguardando revisão admite decisão; aprovado ou devolvido só se baixa. */
	podeDecidir: boolean
	motivo: string
	aoMudarMotivo?: (motivo: string) => void
	aoAprovar?: () => void
	aoSolicitarCorrecao?: () => void
	aoBaixar?: () => void
	/** Enquanto uma ação está no ar, os botões ficam desligados. */
	ocupado?: boolean
	/** C07: o diálogo de download, por cima da C03. */
	download?: DialogoDownloadProps
}

/** C03 · Correspondente — documento em revisão (RB0YL); com `download`, a C07 (EZdkb). */
export function Documento(props: DocumentoProps) {
	return (
		<TelaHub
			navbar={{
				ativa: 'financiamentos',
				areas: AREAS_DO_CORRESPONDENTE,
				iniciais: props.iniciais,
				perfilHref: props.perfilHref,
				perfilRotulo: props.perfilRotulo,
				temNotificacao: true,
				acao:
					props.podeDecidir && !props.ocupado && props.aoAprovar
						? { rotulo: 'Aprovar documento', icone: Check, aoClicar: props.aoAprovar }
						: {
								rotulo: 'Aprovar documento',
								icone: Check,
								desabilitado: true,
								dica: props.podeDecidir ? undefined : 'Este documento já foi revisado',
							},
			}}
		>
			<Cabecalho titulo={props.titulo} subtitulo={props.subtitulo} />
			<Colunas
				lateral={
					<>
						<Painel titulo="Decisão" subtitulo="O corretor é avisado na hora">
							<div className="dwhub-decisao-documento">
								<Botao
									variante="primario"
									icone={Check}
									desabilitado={!props.podeDecidir || props.ocupado}
									aoClicar={props.aoAprovar}
								>
									Aprovar documento
								</Botao>
								<Botao
									variante="secundario"
									icone={RotateCcw}
									desabilitado={!props.podeDecidir || props.ocupado || !props.motivo.trim()}
									aoClicar={props.aoSolicitarCorrecao}
								>
									Solicitar correção
								</Botao>
								<AreaDeTexto
									rotulo="Motivo da correção (vira tarefa para o corretor)"
									altura={92}
									value={props.motivo}
									disabled={!props.podeDecidir}
									onChange={e => props.aoMudarMotivo?.(e.target.value)}
								/>
							</div>
						</Painel>
						<Painel titulo="Sobre o arquivo">
							<ListaDados dados={props.dados} peso={600} rotuloFixo />
						</Painel>
					</>
				}
			>
				<section className="dwhub-visualizador" aria-label="Visualizador">
					<div className="dwhub-visualizador-barra">
						<FileText size={18} />
						<strong>{props.nomeArquivo}</strong>
						<button
							type="button"
							className="dwhub-visualizador-icone"
							data-slot="visualizador-diminuir-zoom"
							aria-label="Diminuir zoom"
							onClick={pendente('visualizador-de-documento')}
						>
							<ZoomOut size={17} aria-hidden />
						</button>
						<button
							type="button"
							className="dwhub-visualizador-icone"
							data-slot="visualizador-aumentar-zoom"
							aria-label="Aumentar zoom"
							onClick={pendente('visualizador-de-documento')}
						>
							<ZoomIn size={17} aria-hidden />
						</button>
						<button
							type="button"
							className="dwhub-visualizador-icone"
							data-slot="visualizador-girar"
							aria-label="Girar"
							onClick={pendente('visualizador-de-documento')}
						>
							<RotateCw size={17} aria-hidden />
						</button>
						<button
							type="button"
							className="dwhub-visualizador-baixar"
							data-slot="visualizador-baixar"
							onClick={props.aoBaixar}
							disabled={props.ocupado}
						>
							<Download size={15} />
							Baixar para enviar à Caixa
						</button>
					</div>
					{/* Sem rota que devolva o arquivo sem carimbar (lacuna 2 da spec): a página é o esquema do pen. */}
					<div className="dwhub-visualizador-pagina" aria-hidden>
						<div className="dwhub-visualizador-folha">
							<span data-forma="cabecalho" />
							<span />
							<span />
							<span data-forma="borrao" />
							<span style={{ width: 240 }} />
							<span style={{ width: 300 }} />
						</div>
					</div>
					<p className="dwhub-visualizador-marca">
						<ShieldCheck size={15} />
						Marca d'água com seu nome no arquivo · toda abertura e download vão para a auditoria
					</p>
				</section>
			</Colunas>
			{props.download ? <DialogoDownload {...props.download} /> : null}
		</TelaHub>
	)
}

export interface DialogoDownloadProps {
	/** "comprovante-residencia.pdf · Ana Paula Santos" */
	arquivo: string
	finalidade: Finalidade
	descricao: string
	/** Como a marca sai no PDF, com o nome de quem baixa. */
	exemploDaMarca: string
	baixando?: boolean
	aoEscolher?: (finalidade: Finalidade) => void
	aoDescrever?: (descricao: string) => void
	aoCancelar?: () => void
	aoBaixar?: () => void
}

/** C07 · Diálogo (rH3fM): a finalidade declarada vai para a auditoria junto com o download. */
function DialogoDownload(props: DialogoDownloadProps) {
	const faltaDescricao = props.finalidade === 'OUTRO' && !props.descricao.trim()
	return (
		<div className="dwhub-fundo-escurecido">
			<div className="dwhub-dialogo" role="dialog" aria-modal="true" aria-labelledby="dwhub-dialogo-titulo">
				<header className="dwhub-dialogo-cabecalho">
					<span className="dwhub-dialogo-icone">
						<Download size={21} />
					</span>
					<div className="dwhub-dialogo-copy">
						<h2 id="dwhub-dialogo-titulo">Baixar documento</h2>
						<p>{props.arquivo}</p>
					</div>
				</header>
				<div className="dwhub-dialogo-corpo">
					<p className="dwhub-dialogo-texto">
						O arquivo sai do Hub quando você baixa. Diga para quê, porque o registro fica com o seu nome.
					</p>
					<fieldset className="dwhub-opcoes">
						<legend>Para que você vai usar</legend>
						{FINALIDADES.map(f => (
							<label
								key={f.id}
								className="dwhub-opcao"
								data-slot="opcao"
								data-escolhida={props.finalidade === f.id || undefined}
							>
								<input
									type="radio"
									name="finalidade"
									value={f.id}
									checked={props.finalidade === f.id}
									onChange={() => props.aoEscolher?.(f.id)}
								/>
								<span className="dwhub-opcao-marca">
									{props.finalidade === f.id ? <Check size={11} strokeWidth={3} /> : null}
								</span>
								{f.rotulo}
							</label>
						))}
						<div className="dwhub-opcao-descricao">
							<AreaDeTexto
								rotulo="Descreva a finalidade (obrigatório)"
								altura={72}
								placeholder="O que você vai fazer com o arquivo — este texto vai para a auditoria."
								value={props.descricao}
								onChange={e => props.aoDescrever?.(e.target.value)}
							/>
						</div>
					</fieldset>
					<div className="dwhub-dialogo-marca">
						<strong>
							<Stamp size={18} />O PDF sai marcado
						</strong>
						<p>{props.exemploDaMarca}</p>
					</div>
					<p className="dwhub-dialogo-aviso">
						<ShieldAlert size={18} />
						Apague o arquivo do seu computador depois de enviar à Caixa.
					</p>
				</div>
				<footer className="dwhub-dialogo-rodape">
					<Botao variante="secundario" aoClicar={props.aoCancelar}>
						Cancelar
					</Botao>
					<Botao
						variante="primario"
						icone={Download}
						desabilitado={faltaDescricao || props.baixando}
						aoClicar={props.aoBaixar}
					>
						{props.baixando ? 'Baixando…' : 'Baixar e registrar'}
					</Botao>
				</footer>
			</div>
		</div>
	)
}
