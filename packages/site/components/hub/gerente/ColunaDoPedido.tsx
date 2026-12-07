import type { LucideIcon } from 'lucide-react'
import {
	BellRing,
	Clock,
	Copy,
	Info,
	Link2Off,
	Mail,
	MailWarning,
	MapPin,
	Phone,
	Save,
	ShieldCheck,
	User,
} from 'lucide-react'
import type { CSSProperties } from 'react'
import { espaco } from '@/lib/hub/escala'
import { Botao } from '../Botao'
import { Campo } from '../Campo'
import { Nota } from '../Nota'
import { Painel } from '../Painel'

/** A16.6 · O que o titular pediu (Rk3ss → kxuOJ): a descrição, nas palavras dele. */
export function DescricaoDoPedido(props: {
	/** "Como chegou pelo WhatsApp, nas palavras dele" */
	subtitulo: string
	descricao: string
	/** A nota abaixo: o que falta para andar ("Confirme a identidade antes de responder…"). */
	nota?: string
}) {
	return (
		<Painel titulo="O que o titular pediu" subtitulo={props.subtitulo}>
			<div className="dwhub-pedido-corpo">
				<p>{props.descricao}</p>
				{props.nota ? <Nota icone={ShieldCheck}>{props.nota}</Nota> : null}
			</div>
		</Painel>
	)
}

export interface DadosCorrigiveis {
	nome: string
	email: string
	telefone: string
	endereco: string
}

/** A16.3 · Dados do titular (rDcu0): nome, e-mail, telefone e endereço; o CPF não se corrige. */
export function CorrecaoDeDados(props: {
	valores: DadosCorrigiveis
	/** "Rodrigo Caldas, o correspondente, será avisado: …"; nulo quando não há processo ativo. */
	aviso: string | null
	/**
	 * O titular é o lead da página de contato (task 75): só tem o nome e o WhatsApp que deixou, e são os dois
	 * campos que se corrigem.
	 */
	soContato?: boolean
	salvando?: boolean
	erro?: string
	aoMudar?: (campo: keyof DadosCorrigiveis, valor: string) => void
	aoSalvar?: () => void
}) {
	const v = props.valores
	const mudar = (campo: keyof DadosCorrigiveis) => (e: { target: { value: string } }) =>
		props.aoMudar?.(campo, e.target.value)
	return (
		<Painel
			titulo="Dados do titular"
			subtitulo={
				props.soContato
					? 'Lead da página de contato: só o nome e o WhatsApp que ele deixou'
					: 'Corrija só o que o titular pediu · o CPF não se corrige'
			}
		>
			<form className="dwhub-formulario" noValidate onSubmit={e => e.preventDefault()}>
				{props.soContato ? (
					<div className="dwhub-formulario-linha">
						<Campo rotulo="Nome completo" icone={User} value={v.nome} onChange={mudar('nome')} />
						<Campo rotulo="WhatsApp" icone={Phone} value={v.telefone} onChange={mudar('telefone')} />
					</div>
				) : (
					<>
						<div className="dwhub-formulario-linha">
							<Campo rotulo="Nome completo" icone={User} value={v.nome} onChange={mudar('nome')} />
							<Campo rotulo="E-mail" icone={Mail} value={v.email} onChange={mudar('email')} />
						</div>
						<div className="dwhub-formulario-linha">
							<Campo rotulo="Telefone" icone={Phone} value={v.telefone} onChange={mudar('telefone')} />
							<Campo
								rotulo="Endereço"
								icone={MapPin}
								ajuda="Novo no cadastro: só a correção preenche."
								value={v.endereco}
								onChange={mudar('endereco')}
							/>
						</div>
					</>
				)}
				{props.aviso ? (
					<Nota icone={BellRing}>{props.aviso}</Nota>
				) : (
					<Nota icone={ShieldCheck}>Sem negociação ativa: ninguém precisa ser avisado.</Nota>
				)}
				{props.erro ? (
					<p className="dwhub-erro" role="alert">
						{props.erro}
					</p>
				) : null}
				<Botao variante="primario" icone={Save} desabilitado={props.salvando} aoClicar={props.aoSalvar}>
					{props.salvando ? 'Salvando…' : 'Salvar correção'}
				</Botao>
			</form>
		</Painel>
	)
}

/** Onde a cópia está: ainda não gerada, viva (com as datas e as contagens) ou já apagada pela rotina. */
export type EstadoDaCopia =
	| { tipo: 'nao-gerada' }
	/** `conteudo`: "5 seções com dados · 3 documentos · 4,2 MB" — contagens, nunca o link. */
	| { tipo: 'gerada'; geradaEm: string; expiraEm: string; conteudo: string }
	| { tipo: 'expirada'; expirouEm: string }

export type ArquivoDaCopia = 'pdf' | 'zip'

const LINKS: { arquivo: ArquivoDaCopia; nome: string }[] = [
	{ arquivo: 'pdf', nome: 'dados.pdf' },
	{ arquivo: 'zip', nome: 'documentos.zip' },
]

const SECOES =
	'Entram: cadastro, jornada no app, acompanhamento comercial, conversas com a Duda, interesses, visitas, ' +
	'negociações, consultas de crédito, financiamento, follow-up mensal, documentos, quem acessou os documentos, ' +
	'registro de ações, aparelhos e pedidos sobre os dados.'

/** A nota do painel, pelo estado: a guarda e o link, o telefone do titular sem e-mail, ou a expiração. */
function notaDaCopia(
	copia: EstadoDaCopia,
	semEmail: boolean,
	respondido: boolean,
): { icone: LucideIcon; texto: string } {
	if (copia.tipo === 'expirada') {
		// Em análise o botão do painel é o "Gerar cópia"; o "Reenviar link" só existe depois da resposta.
		if (!respondido) {
			return {
				icone: Info,
				texto: 'A cópia saiu do bucket depois de 7 dias. Gere de novo antes de responder.',
			}
		}
		return semEmail
			? {
					icone: Info,
					texto: 'A cópia saiu do bucket depois de 7 dias. Gere de novo para copiar novos links.',
				}
			: {
					icone: Info,
					texto:
						'A cópia saiu do bucket depois de 7 dias. Reenviar link gera a cópia de novo e manda os links ao e-mail cadastrado.',
				}
	}
	if (copia.tipo === 'gerada' && semEmail) {
		return {
			icone: Phone,
			texto:
				'O titular não tem e-mail: copie os links e mande pelo telefone cadastrado. Cada cópia fica registrada no histórico, sem o link.',
		}
	}
	return {
		icone: Clock,
		texto: 'A cópia fica guardada por 7 dias. Os links vão só no e-mail da resposta e valem 72 horas.',
	}
}

/**
 * A16.9–A16.11 · Cópia dos dados (GZYzk): o que entra, o estado da cópia e, no titular sem e-mail com
 * cópia viva, os dois links com "Copiar". O link nunca aparece na tela: "Copiar" pede URLs novas à
 * API e as põe na área de transferência — o histórico grava só que foi copiado.
 */
export function CopiaDosDados(props: {
	copia: EstadoDaCopia
	semEmail: boolean
	/** Depois da resposta, a cópia vencida se renova pelo "Reenviar link" do cabeçalho. */
	respondido?: boolean
	/** "Gerar cópia" ou "Gerar de novo"; ausente quando o estado não deixa gerar. */
	acao?: {
		rotulo: string
		icone: LucideIcon
		variante: 'primario' | 'secundario'
		aoClicar?: () => void
		/** Ao lado do botão: "Os links já copiados deixam de valer." no "Gerar de novo" do titular sem e-mail. */
		aviso?: string
	}
	ocupado?: boolean
	erro?: string
	aoCopiar?: (arquivo: ArquivoDaCopia) => void
	/** Conversas da Duda com o mesmo WhatsApp que ninguém ligou ao titular: ficam fora do PDF (D-33). */
	conversasSoltas?: number
}) {
	const { copia } = props
	const situacao =
		copia.tipo === 'gerada'
			? { rotulo: 'Situação', valor: `Gerada em ${copia.geradaEm} · expira em ${copia.expiraEm}` }
			: {
					rotulo: 'Situação',
					valor: copia.tipo === 'expirada' ? `Expirada em ${copia.expirouEm}` : 'Não gerada',
					tom: 'apagado' as const,
				}
	const nota = notaDaCopia(copia, props.semEmail, props.respondido ?? false)
	return (
		<Painel titulo="Cópia dos dados" subtitulo="Tudo o que o Hub guarda sobre o titular, em dois arquivos">
			<div className="dwhub-copia">
				<dl className="dwhub-lista dwhub-dados" style={{ '--dado-respiro': espaco(8) } as CSSProperties}>
					<div className="dwhub-dado">
						<dt>Arquivos</dt>
						<dd>dados.pdf · documentos.zip</dd>
					</div>
					<div className="dwhub-dado">
						<dt>{situacao.rotulo}</dt>
						<dd data-tom={situacao.tom}>{situacao.valor}</dd>
					</div>
					{copia.tipo === 'gerada' ? (
						<div className="dwhub-dado">
							<dt>Conteúdo</dt>
							<dd>{copia.conteudo}</dd>
						</div>
					) : null}
					{copia.tipo === 'gerada' && props.semEmail
						? LINKS.map(link => (
								<div key={link.arquivo} className="dwhub-dado" data-link>
									<dt>{link.nome}</dt>
									<dd>link de 72 horas</dd>
									<Botao
										variante="secundario"
										icone={Copy}
										desabilitado={props.ocupado}
										aoClicar={() => props.aoCopiar?.(link.arquivo)}
									>
										Copiar link
									</Botao>
								</div>
							))
						: null}
				</dl>
				<div className="dwhub-pedido-corpo">
					<p>{SECOES}</p>
					<Nota icone={nota.icone}>{nota.texto}</Nota>
					{props.conversasSoltas ? (
						<Nota tom="warn" icone={Link2Off}>
							{`${
								props.conversasSoltas === 1
									? '1 conversa com o mesmo WhatsApp não está ligada a este titular e não entra na cópia.'
									: `${props.conversasSoltas} conversas com o mesmo WhatsApp não estão ligadas a este titular e não entram na cópia.`
							} Confira se é dele antes de responder.`}
						</Nota>
					) : null}
					{props.erro ? (
						<p className="dwhub-erro" role="alert">
							{props.erro}
						</p>
					) : null}
					{props.acao ? (
						<div className="dwhub-copia-acao">
							<Botao
								variante={props.acao.variante}
								icone={props.acao.icone}
								desabilitado={props.ocupado}
								aoClicar={props.acao.aoClicar}
							>
								{props.ocupado && props.acao.variante === 'primario' ? 'Gerando…' : props.acao.rotulo}
							</Botao>
							{props.acao.aviso ? <span>{props.acao.aviso}</span> : null}
						</div>
					) : null}
				</div>
			</div>
		</Painel>
	)
}

/** A16.7 · Resposta enviada (pj2bl): o texto anexado ao pedido, e o aviso quando o e-mail falhou. */
export function RespostaEnviada(props: {
	/** "Anexada ao pedido em 23/09 · para bruna.ferraz@gmail.com" */
	subtitulo: string
	texto: string
	falhou: boolean
}) {
	return (
		<Painel titulo="Resposta enviada" subtitulo={props.subtitulo}>
			<div className="dwhub-pedido-corpo">
				<p>{props.texto}</p>
				{props.falhou ? (
					<Nota tom="warn" icone={MailWarning}>
						O e-mail não chegou: o provedor não respondeu. A resposta continua anexada — reenvie para o mesmo
						endereço.
					</Nota>
				) : null}
			</div>
		</Painel>
	)
}
