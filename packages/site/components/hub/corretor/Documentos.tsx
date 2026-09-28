import {
	ClockFading,
	FileCheck,
	FileClock,
	FileText,
	FileX,
	Lock,
	type LucideIcon,
	Paperclip,
	ShieldCheck,
	Upload,
	Wallet,
} from 'lucide-react'
import { rotaDaPendencia } from '@/lib/hub/pendencias'
import { Botao } from '../Botao'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { Cabecalho } from '../Cabecalho'
import { Campo } from '../Campo'
import { Colunas } from '../Colunas'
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
	/** "RG e CPF" */
	nome: string
	/** "Enviado no app · aprovado por Rodrigo Caldas em 14/08" */
	detalhe: string
	situacao: SituacaoNaChecklist
	/** "Abrir", "Anexar" ou "Pedir ao admin". */
	acao: string
	/** Com ela, a ação da linha vem desabilitada com esta dica — hoje só "Pedir ao admin" sem negociação. */
	dica?: string
}

export interface DocumentosDoClienteProps {
	iniciais: string
	cliente: string
	/** "7 de 9 aprovados pelo correspondente" */
	resumo: string
	/** "Acesso ativo enquanto a negociação estiver aberta" */
	prazo: string
	/** O tamanho máximo por arquivo que vale agora (G05), em MB: "até N MB" na área de envio. */
	limiteDeArquivoMb: number
	/** Completo, para o WhatsApp do cabeçalho; sem ele, não há botão. */
	telefone: string | null
	documentos: DocumentoNaChecklist[]
	/** O tipo escolhido no formulário de anexo. */
	tipoEscolhido: string
	/** O arquivo já escolhido; null enquanto não há. */
	arquivo: string | null
	anexando?: boolean
	/** Sem negociação ativa, o anexo não tem onde pendurar: o botão desliga com esta dica. */
	dicaSemNegociacao?: string
	erro?: string
	/** Recebe a chave da linha, não o tipo: o tipo repete quando a leva pede dois do mesmo. */
	aoAgir?: (chave: string, acao: string) => void
	aoEscolherArquivo?: (arquivo: File) => void
	aoAnexar?: () => void
	/**
	 * A renda do cliente, que decide se a primeira leva pede contracheque: `rotulo` nulo enquanto
	 * ninguém declarou (a sinalização recusa assim). Sem a prop, o painel não aparece.
	 */
	renda?: { rotulo: string | null; aoDeclarar?: () => void }
	/**
	 * Dentro da aba Documentos do cliente (B16, teste de 28/09): sem a moldura de página nem o
	 * cabeçalho, que a tela do cliente já tem.
	 */
	embutido?: boolean
}

const SUBTITULO = 'Depois do início da negociação, o cliente manda por WhatsApp e você anexa aqui'

/** Leva ao formulário de anexo e foca nele: o verde da navbar da B09 e o próximo passo da B16. */
export function irParaOAnexo() {
	const alvo = document.getElementById('anexar-documento')
	alvo?.scrollIntoView({ behavior: 'smooth', block: 'start' })
	alvo?.querySelector<HTMLElement>('input, select, button')?.focus()
}

/** B09 · Corretor — documentos do cliente (UpAcZ). */
export function DocumentosDoCliente(props: DocumentosDoClienteProps) {
	// Na aba do cliente, a moldura e o cabeçalho saem, mas o WhatsApp fica: é por ele que chegam os
	// arquivos (review do Codex na #109).
	if (props.embutido)
		return (
			<>
				<div className="dwhub-barra-da-aba">
					<span>{SUBTITULO}</span>
					<div className="dwhub-barra-da-aba-acoes">
						<BotaoWhatsApp telefone={props.telefone} />
					</div>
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
				temNotificacao: true,
				acao: {
					rotulo: 'Anexar documento',
					icone: Paperclip,
					aoClicar: irParaOAnexo,
				},
			}}
		>
			<Cabecalho titulo={`Documentos de ${props.cliente}`} subtitulo={SUBTITULO}>
				<BotaoWhatsApp telefone={props.telefone} />
			</Cabecalho>
			<CorpoDosDocumentos {...props} />
		</TelaHub>
	)
}

/** A regra de acesso, o anexo e a lista: o corpo da B09, igual na página e dentro da aba. */
function CorpoDosDocumentos(props: DocumentosDoClienteProps) {
	return (
		<>
			<p className="dwhub-regra">
				<ClockFading size={19} />
				<span>
					Você vê estes documentos enquanto a negociação estiver aberta. Depois que ela for concluída ou
					cancelada, o acesso vai até a data ao lado — depois disso, só o Dono autoriza.
				</span>
				<span className="dwhub-regra-prazo">{props.prazo}</span>
			</p>
			<Colunas
				larguraLateral={440}
				lateral={
					<div className="dwhub-coluna-da-b09">
						{props.renda ? <PainelDaRenda {...props.renda} /> : null}
						<div id="anexar-documento">
							<Painel titulo="Anexar novo documento" subtitulo="Arquivo recebido pelo WhatsApp">
								<div className="dwhub-anexo-novo">
									<label className="dwhub-area-envio" data-slot="area-envio">
										<input
											type="file"
											accept=".pdf,.jpg,.jpeg,.png"
											onChange={e => {
												const arquivo = e.target.files?.[0]
												if (arquivo) props.aoEscolherArquivo?.(arquivo)
											}}
										/>
										<Upload size={26} />
										<span>{props.arquivo ?? 'Arraste o arquivo ou clique para escolher'}</span>
										<small>PDF, JPG ou PNG · até {props.limiteDeArquivoMb} MB</small>
									</label>
									<Campo
										rotulo="Tipo do documento"
										icone={FileText}
										value={props.tipoEscolhido}
										erro={props.erro}
										readOnly
										title="O tipo vem da linha: use 'Anexar' no documento"
									/>
									<Nota icone={ShieldCheck}>O correspondente é avisado assim que você anexar.</Nota>
									<Botao
										variante="primario"
										icone={Paperclip}
										desabilitado={!props.arquivo || props.anexando || Boolean(props.dicaSemNegociacao)}
										dica={props.dicaSemNegociacao}
										aoClicar={props.aoAnexar}
									>
										{props.anexando ? 'Anexando…' : 'Anexar ao processo'}
									</Botao>
								</div>
							</Painel>
						</div>
					</div>
				}
			>
				<Painel
					titulo="Documentos do processo"
					subtitulo={props.resumo}
					acao={{ rotulo: 'Ver histórico', href: rotaDaPendencia('historico-de-documentos') }}
				>
					<div className="dwhub-lista">
						{props.documentos.map(doc => {
							const s = SITUACAO[doc.situacao]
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
									{doc.dica ? (
										<Botao variante="secundario" compacto desabilitado dica={doc.dica}>
											{doc.acao}
										</Botao>
									) : (
										<button
											type="button"
											className="dwhub-link"
											data-slot="link"
											onClick={() => props.aoAgir?.(doc.chave, doc.acao)}
										>
											{doc.acao}
										</button>
									)}
								</div>
							)
						})}
					</div>
				</Painel>
			</Colunas>
		</>
	)
}

/** Sem renda, o aviso e o botão; com renda, o que foi declarado e o "Trocar". */
function PainelDaRenda(props: { rotulo: string | null; aoDeclarar?: () => void }) {
	return (
		<Painel titulo="Renda do cliente" subtitulo={props.rotulo ?? 'Ainda não declarada'}>
			<div className="dwhub-pendencia">
				<p>
					{props.rotulo
						? 'Formal pede dois contracheques na primeira leva. Troque se a renda do cliente mudou.'
						: 'A primeira leva depende da renda: sem ela, a documentação anexada não pode ser sinalizada.'}
				</p>
				<Botao variante={props.rotulo ? 'secundario' : 'primario'} icone={Wallet} aoClicar={props.aoDeclarar}>
					{props.rotulo ? 'Trocar' : 'Declarar renda'}
				</Botao>
			</div>
		</Painel>
	)
}
