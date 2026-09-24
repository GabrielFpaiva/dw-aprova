import {
	ArrowRight,
	CircleCheckBig,
	Clock3,
	IdCard,
	LoaderCircle,
	type LucideIcon,
	Mail,
	Phone,
	ShieldAlert,
	ShieldCheck,
	TriangleAlert,
	User,
	UserPlus,
	UserRoundCheck,
	UserX,
} from 'lucide-react'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Campo } from '../Campo'
import { CampoDeConfirmacao } from '../CampoDeConfirmacao'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Colunas } from '../Colunas'
import { AREAS_DO_CORRETOR } from '../Navbar'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'

/** Os campos escritos do cadastro manual, na ordem do pen, com os nomes do `POST /clientes`. */
export type CampoDeTexto = 'nome' | 'cpf' | 'telefone' | 'email' | 'corretorId'

/** Os campos escritos mais a confirmação do consentimento, que é a última linha do formulário. */
export type CampoDoCliente = CampoDeTexto | 'consentimento'

/** O que o formulário guarda. O consentimento é booleano: marcado ou não. */
export type ValoresDoCliente = Record<CampoDeTexto, string> & { consentimento: boolean }

/**
 * Quem está cadastrando. O corretor não escolhe responsável — o cliente nasce na carteira de quem
 * cadastrou —, então a tela dele não tem o campo e a validação não o cobra.
 */
export type ModoDoCadastro = 'admin' | 'corretor'

/** O que a consulta de crédito devolveu, do ponto de vista da tela. */
export type ResultadoDeCredito = 'LIBERADO' | 'BLOQUEADO' | 'SEM_RESPOSTA'

/**
 * O desfecho do cadastro. `BLOQUEADO` abre um lead sozinho, e a tela precisa dizer de quem é a
 * fila; os outros dois só oferecem o lead, que segue sendo ato de quem cadastrou.
 */
export type CreditoDoCadastro =
	| { resultado: 'LIBERADO'; leadAberto?: boolean }
	| { resultado: 'BLOQUEADO'; leadDe: string }
	| { resultado: 'SEM_RESPOSTA'; leadAberto?: boolean }

export const ROTULO_DO_CAMPO: Record<CampoDoCliente, string> = {
	nome: 'Nome completo',
	cpf: 'CPF',
	telefone: 'Telefone',
	email: 'E-mail',
	corretorId: 'Corretor responsável',
	consentimento: 'Autorização da consulta',
}

/** A frase que o admin ou o corretor confirma antes de o CPF ir ao bureau. */
export const CONFIRMACAO_DE_CONSENTIMENTO = 'Confirmo que a pessoa autorizou a consulta do CPF'

/** Um campo errado: a mensagem embaixo do campo e o resumo na lista de Pendências (A14.2). */
export interface ErroDoCampo {
	/** "CPF incompleto. Confira os 11 dígitos." */
	mensagem: string
	/** "Faltou um dígito" */
	pendencia: string
}

/** O cliente que já tem o CPF (A14.1 · Cliente já cadastrado). */
export interface ClienteExistente {
	nome: string
	/** "312.884.705-19 · carteira de Marina Souza" */
	detalhe: string
	/** "04/03/2026" */
	cadastradoEm: string
	/** "1 negociação ativa · 2 interesses" */
	resumo: string
	/** "Em negociação" */
	etapa: string
}

export type EstadoDoCadastro =
	| { tipo: 'formulario' }
	| { tipo: 'criando' }
	| { tipo: 'invalido'; erros: Partial<Record<CampoDoCliente, ErroDoCampo>> }
	| { tipo: 'cpf-existente'; existente: ClienteExistente }
	| { tipo: 'criado'; credito: CreditoDoCadastro }

export interface NovoClienteProps {
	iniciais: string
	perfilHref?: string
	valores: ValoresDoCliente
	corretores: { valor: string; rotulo: string }[]
	estado: EstadoDoCadastro
	/** Quem está cadastrando. Sem isto, a tela é a do administrador. */
	modo?: ModoDoCadastro
	/** Uma falha que não é de campo (rede, servidor), embaixo dos botões. */
	erro?: string
	aoMudar?: (campo: CampoDeTexto, valor: string) => void
	aoConsentir?: (marcado: boolean) => void
	aoCriar?: () => void
	aoCancelar?: () => void
	aoAbrirExistente?: () => void
	aoVoltar?: () => void
	aoAbrirLead?: () => void
	aoRegistrarInteresse?: () => void
	aoAbrirCliente?: () => void
	aoCadastrarOutro?: () => void
}

const QUANTOS = ['Nenhum', 'Um', 'Dois', 'Três', 'Quatro', 'Cinco']

/** Uma linha da coluna da direita: título, detalhe e o selo (A14 · Itens). Com ação, vira botão. */
interface Passo {
	titulo: string
	detalhe: string
	selo: [TomSelo, string]
	aoClicar?: () => void
}

function Passos({ passos }: { passos: Passo[] }) {
	return (
		<div className="dwhub-lista">
			{passos.map(p => {
				const conteudo = (
					<>
						<span className="dwhub-linha-acao-copy">
							<strong>{p.titulo}</strong>
							<span>{p.detalhe}</span>
						</span>
						<Selo tom={p.selo[0]}>{p.selo[1]}</Selo>
					</>
				)
				return p.aoClicar ? (
					<button
						key={p.titulo}
						type="button"
						className="dwhub-linha-acao"
						data-slot="linha-acao"
						data-respiro="13"
						onClick={p.aoClicar}
					>
						{conteudo}
					</button>
				) : (
					<div key={p.titulo} className="dwhub-linha-acao" data-respiro="13">
						{conteudo}
					</div>
				)
			})}
		</div>
	)
}

const ICONE_DO_CAMPO: Record<Exclude<CampoDeTexto, 'corretorId'>, LucideIcon> = {
	nome: User,
	cpf: IdCard,
	telefone: Phone,
	email: Mail,
}

const AJUDA: Partial<Record<CampoDeTexto, string>> = {
	cpf: 'Conferido contra a base antes de salvar.',
	corretorId: 'Define de quem é a carteira. Dá para trocar depois.',
}

/**
 * A14 · criar novo cliente, com os estados A14.1 a A14.6. O administrador vê o CBEL2 e escolhe o
 * corretor responsável; o corretor vê o B14, sem esse campo, porque o cliente nasce na carteira
 * dele.
 */
export function NovoCliente(props: NovoClienteProps) {
	const { estado } = props
	const modo = props.modo ?? 'admin'
	const criando = estado.tipo === 'criando'
	const criado = estado.tipo === 'criado'
	const erros = estado.tipo === 'invalido' ? estado.erros : {}
	const corretor = props.corretores.find(c => c.valor === props.valores.corretorId)?.rotulo ?? ''

	const erroDoCampo = (campo: CampoDoCliente): string | undefined => {
		if (estado.tipo === 'cpf-existente' && campo === 'cpf') return 'Esse CPF já tem cadastro no Hub.'
		return erros[campo]?.mensagem
	}

	const campo = (nome: Exclude<CampoDeTexto, 'corretorId'>) => (
		<Campo
			key={nome}
			rotulo={ROTULO_DO_CAMPO[nome]}
			icone={ICONE_DO_CAMPO[nome]}
			// Depois de criado, "conferido contra a base" já não é promessa: o pen tira a ajuda do CPF.
			ajuda={criado ? undefined : AJUDA[nome]}
			erro={erroDoCampo(nome)}
			value={props.valores[nome]}
			disabled={criando}
			readOnly={criado}
			inputMode={nome === 'cpf' || nome === 'telefone' ? 'numeric' : nome === 'email' ? 'email' : undefined}
			autoComplete={
				nome === 'nome' ? 'name' : nome === 'email' ? 'email' : nome === 'telefone' ? 'tel' : 'off'
			}
			onChange={e => props.aoMudar?.(nome, e.target.value)}
		/>
	)

	const nota = (() => {
		switch (estado.tipo) {
			case 'cpf-existente':
				return (
					<Nota tom="danger" icone={UserX}>
						O Hub não cria um segundo cadastro para o mesmo CPF. Abra o cliente que já existe.
					</Nota>
				)
			case 'invalido': {
				const n = Object.keys(estado.erros).length
				const quantos = QUANTOS[n] ?? String(n)
				return (
					<Nota tom="danger" icone={TriangleAlert}>
						{`${quantos} ${n === 1 ? 'campo precisa' : 'campos precisam'} de ajuste. Nada foi salvo e o que você digitou continua aqui.`}
					</Nota>
				)
			}
			case 'criado': {
				const c = estado.credito
				if (c.resultado === 'BLOQUEADO')
					return (
						<Nota tom="warn" icone={ShieldAlert}>
							{`Cliente criado, mas a consulta de crédito bloqueou a continuação. O lead abriu ${
								modo === 'corretor' ? 'na sua fila' : `na fila de ${c.leadDe}`
							}.`}
						</Nota>
					)
				if (c.resultado === 'SEM_RESPOSTA')
					return (
						<Nota tom="info" icone={Clock3}>
							Cliente criado. A consulta de crédito não respondeu a tempo e o Hub vai tentar de novo sozinho.
						</Nota>
					)
				return (
					<Nota tom="green" icone={CircleCheckBig}>
						{`Cliente criado e já ${
							modo === 'corretor' ? 'na sua carteira' : `na carteira de ${corretor}`
						}. O cadastro foi registrado na auditoria com o seu nome.`}
					</Nota>
				)
			}
			case 'criando':
				return (
					<Nota tom="info" icone={LoaderCircle}>
						Criando o cadastro e consultando o crédito. Não feche a tela — leva alguns segundos.
					</Nota>
				)
			default:
				return (
					<Nota icone={ShieldCheck}>
						{modo === 'corretor'
							? 'O cadastro e o consentimento entram na auditoria com o seu nome. O cliente nasce na sua carteira.'
							: 'O cadastro e o consentimento entram na auditoria com o seu nome. O cliente só aparece no app depois que tiver uma negociação.'}
					</Nota>
				)
		}
	})()

	const lateral = (() => {
		switch (estado.tipo) {
			case 'cpf-existente': {
				const e = estado.existente
				return {
					titulo: 'Cliente já cadastrado',
					subtitulo: 'Encontrado pelo CPF',
					passos: [
						{ titulo: e.nome, detalhe: e.detalhe, selo: ['green', 'Ativo'] },
						{ titulo: `Cadastrado em ${e.cadastradoEm}`, detalhe: e.resumo, selo: ['info', e.etapa] },
					] satisfies Passo[],
					botoes: [
						{ rotulo: 'Abrir cliente', icone: ArrowRight, aoClicar: props.aoAbrirExistente },
						{ rotulo: 'Voltar ao formulário', aoClicar: props.aoVoltar },
					],
				}
			}
			case 'invalido':
				return {
					titulo: 'Pendências',
					subtitulo: 'Corrija para continuar',
					passos: (Object.entries(estado.erros) as [CampoDoCliente, ErroDoCampo][]).map(([c, e]) => ({
						titulo: ROTULO_DO_CAMPO[c],
						detalhe: e.pendencia,
						selo: ['danger', 'Erro'] as [TomSelo, string],
					})),
					botoes: [
						{ rotulo: 'Criar cliente', icone: UserPlus, aoClicar: props.aoCriar },
						{ rotulo: 'Cancelar', aoClicar: props.aoCancelar },
					],
				}
			case 'criado': {
				const c = estado.credito
				const consulta: Passo =
					c.resultado === 'LIBERADO'
						? {
								titulo: 'Consulta de crédito',
								detalhe: 'Liberou a continuação',
								selo: ['green', 'Liberado'],
							}
						: c.resultado === 'BLOQUEADO'
							? {
									titulo: 'Consulta de crédito',
									detalhe: 'Bloqueou a continuação',
									selo: ['danger', 'Bloqueado'],
								}
							: {
									titulo: 'Consulta de crédito',
									detalhe: 'Sem resposta do bureau. O Hub reconsulta sozinho.',
									selo: ['neutro', 'Na fila'],
								}
				// Bloqueado já abriu o lead sozinho: a tela diz de quem é a fila em vez de oferecer o que
				// já aconteceu, e registrar interesse não cabe em quem não pode continuar.
				const passos: Passo[] =
					c.resultado === 'BLOQUEADO'
						? [
								consulta,
								{
									titulo: modo === 'corretor' ? 'Lead na sua fila' : `Lead na fila de ${c.leadDe}`,
									detalhe:
										modo === 'corretor'
											? 'A recuperação começa por você'
											: 'Quem recebeu começa a recuperação',
									selo: ['warn', 'Aberto'],
								},
							]
						: [
								consulta,
								{
									titulo: 'Abrir um lead',
									detalhe: 'Para acompanhar no funil comercial',
									selo: c.leadAberto ? ['green', 'Aberto'] : ['green', 'Sugerido'],
									aoClicar: c.leadAberto ? undefined : props.aoAbrirLead,
								},
								{
									titulo: 'Registrar um interesse',
									detalhe: 'Quando o cliente já tem unidade em vista',
									selo: ['neutro', 'Opcional'],
									aoClicar: props.aoRegistrarInteresse,
								},
							]
				return {
					titulo: 'Próximos passos',
					subtitulo: 'O que dá para fazer agora',
					passos,
					botoes: [
						{ rotulo: 'Abrir cliente', icone: ArrowRight, aoClicar: props.aoAbrirCliente },
						{ rotulo: 'Cadastrar outro', aoClicar: props.aoCadastrarOutro },
					],
				}
			}
			case 'criando':
				return {
					titulo: 'O que o Hub faz',
					subtitulo: 'Agora, nesta ordem',
					passos: [
						{
							titulo: 'Confere o CPF',
							detalhe: 'Procurando cadastro com o mesmo número',
							selo: ['info', 'Em curso'],
						},
						{
							titulo: 'Consulta o crédito',
							detalhe: 'Decide se segue para negociação ou vira lead',
							selo: ['neutro', 'Na fila'],
						},
					] satisfies Passo[],
					botoes: [
						{ rotulo: 'Criando cliente…', icone: LoaderCircle, desabilitado: true },
						{ rotulo: 'Cancelar', aoClicar: props.aoCancelar },
					],
				}
			default:
				return {
					titulo: 'O que o Hub faz',
					subtitulo: 'Ao salvar este cadastro',
					passos: [
						{
							titulo: 'Confere o CPF',
							detalhe: 'Se já existir, abre o cliente em vez de criar outro',
							selo: ['info-neutro', 'Automático'],
						},
						// O corretor não escolheu responsável, então a tela dele diz onde o cliente vai parar.
						...(modo === 'corretor'
							? [
									{
										titulo: 'Entra na sua carteira',
										detalhe: 'Sem escolher responsável — quem cadastra fica com o cliente',
										selo: ['info-neutro', 'Automático'],
									} satisfies Passo,
								]
							: []),
						{
							titulo: 'Oferece abrir um lead',
							detalhe: 'Para acompanhar o cliente no funil comercial',
							selo: ['neutro', 'Opcional'],
						},
					] satisfies Passo[],
					botoes: [
						{ rotulo: 'Criar cliente', icone: UserPlus, aoClicar: props.aoCriar },
						{ rotulo: 'Cancelar', aoClicar: props.aoCancelar },
					],
				}
		}
	})()

	return (
		<TelaHub
			navbar={{
				ativa: 'clientes',
				...(modo === 'corretor' ? { areas: AREAS_DO_CORRETOR } : {}),
				iniciais: props.iniciais,
				perfilHref: props.perfilHref,
				temNotificacao: true,
				acao: { rotulo: 'Novo cliente', icone: UserPlus },
			}}
		>
			<Cabecalho
				titulo={criado ? 'Cliente criado' : 'Novo cliente'}
				subtitulo={
					criado
						? `${props.valores.nome} · cadastro feito agora`
						: modo === 'corretor'
							? 'Cadastro manual · Meus clientes · Corretor'
							: 'Cadastro manual · Clientes · Administrador geral'
				}
			/>
			<Colunas
				larguraLateral={420}
				lateral={
					<>
						<Painel titulo={lateral.titulo} subtitulo={lateral.subtitulo}>
							<Passos passos={lateral.passos} />
						</Painel>
						<div className="dwhub-acoes-do-formulario">
							{props.erro ? (
								<p className="dwhub-erro" role="alert">
									{props.erro}
								</p>
							) : null}
							{lateral.botoes.map((b, i) => (
								<Botao
									key={b.rotulo}
									variante={i === 0 ? 'primario' : 'secundario'}
									icone={'icone' in b ? b.icone : undefined}
									desabilitado={'desabilitado' in b ? b.desabilitado : undefined}
									aoClicar={b.aoClicar}
								>
									{b.rotulo}
								</Botao>
							))}
						</div>
					</>
				}
			>
				<Painel
					titulo="Dados do cliente"
					subtitulo={criado ? 'Como ficou salvo' : 'Todos os campos são obrigatórios'}
				>
					<form
						className="dwhub-formulario"
						noValidate
						onSubmit={e => e.preventDefault()}
						onKeyDown={e => {
							// Enter num campo cria, como o botão. Sem botão de submit escondido: a régua
							// de fidelidade trata controle fora do catálogo como montado à mão.
							if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !criando && !criado) {
								e.preventDefault()
								props.aoCriar?.()
							}
						}}
					>
						<div className="dwhub-formulario-linha">
							{campo('nome')}
							{campo('cpf')}
						</div>
						<div className="dwhub-formulario-linha">
							{campo('telefone')}
							{campo('email')}
						</div>
						{/* O corretor não escolhe responsável: o cliente nasce na carteira dele (B14, B15). */}
						{modo === 'admin' ? (
							<div className="dwhub-formulario-linha">
								{criado ? (
									<Campo
										rotulo={ROTULO_DO_CAMPO.corretorId}
										icone={UserRoundCheck}
										ajuda={AJUDA.corretorId}
										value={corretor}
										readOnly
									/>
								) : (
									<CampoDeEscolha
										rotulo={ROTULO_DO_CAMPO.corretorId}
										icone={UserRoundCheck}
										ajuda={AJUDA.corretorId}
										opcoes={props.corretores}
										vazio="Escolha o corretor"
										value={props.valores.corretorId}
										disabled={criando}
										onChange={e => props.aoMudar?.('corretorId', e.target.value)}
									/>
								)}
							</div>
						) : null}
						<CampoDeConfirmacao
							rotulo={CONFIRMACAO_DE_CONSENTIMENTO}
							marcado={props.valores.consentimento}
							erro={erroDoCampo('consentimento')}
							desabilitado={criando || criado}
							aoMarcar={props.aoConsentir}
						/>
						{nota}
					</form>
				</Painel>
			</Colunas>
		</TelaHub>
	)
}
