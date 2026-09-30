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
	Users,
	UserX,
} from 'lucide-react'
import type { ValoresDoCadastro } from '@/lib/hub/cadastroDeCliente'
import { ESTADOS_CIVIS } from '@/lib/hub/estadoCivil'
import { useFocoNoPrimeiroInvalido } from '@/lib/hub/focoNoInvalido'
import { ofereceAbrirLead } from '@/lib/hub/leadDoCadastro'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Campo } from '../Campo'
import { CampoDeConfirmacao } from '../CampoDeConfirmacao'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Colunas } from '../Colunas'
import { AREAS_DO_CORRETOR, AREAS_DO_DONO } from '../Navbar'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { Selo, type TomSelo } from '../Selo'
import { TelaHub } from '../TelaHub'

/**
 * Os campos do cadastro manual, na ordem do pen, com os nomes do `POST /clientes`. O estado civil
 * (task 57) veio depois do pen, e fica por último.
 */
export type CampoDoCliente = 'nome' | 'cpf' | 'telefone' | 'email' | 'estadoCivil'

/** Os campos de texto; o estado civil é um select (`CampoDeEscolha`). */
type CampoDeTexto = Exclude<CampoDoCliente, 'estadoCivil'>

export const ROTULO_DO_CAMPO: Record<CampoDoCliente, string> = {
	nome: 'Nome completo',
	cpf: 'CPF',
	telefone: 'Telefone',
	email: 'E-mail',
	estadoCivil: 'Estado civil',
}

/** O que pode ter pendência na A14.2: os campos e a confirmação de consentimento. */
export type CampoComErro = CampoDoCliente | 'consentimento'

/** O título da linha em Pendências (A14.2). */
const ROTULO_DA_PENDENCIA: Record<CampoComErro, string> = {
	...ROTULO_DO_CAMPO,
	consentimento: 'Autorização da consulta',
}

const CONSENTIMENTO = 'Confirmo que a pessoa autorizou a consulta do CPF'

/**
 * O desfecho da consulta de crédito que o `POST /clientes` devolve (`resultado`). `null` é o bureau
 * não configurado: o cliente nasce sem consulta, como antes, e a tela é a A14.3 sem a linha do crédito.
 */
export type CreditoDoCadastro = 'LIBERADO' | 'BLOQUEADO' | 'FALHOU' | null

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
	/** "Cadastrado em 04/03/2026"; o corretor, que só lê a carteira, vê "Atualizado em …". */
	quando: string
	/** "1 negociação ativa · 2 interesses" */
	resumo: string
	/** "Em negociação" */
	etapa: string
}

export type EstadoDoCadastro =
	| { tipo: 'formulario' }
	| { tipo: 'criando' }
	| { tipo: 'invalido'; erros: Partial<Record<CampoComErro, ErroDoCampo>> }
	| { tipo: 'cpf-existente'; existente: ClienteExistente }
	/**
	 * A14.3 (liberado ou sem bureau), A14.5 / B15 (bloqueado: o lead já nasceu na fila de quem é a
	 * carteira) e A14.6 (o bureau não respondeu, a rotina reconsulta).
	 */
	| { tipo: 'criado'; credito: CreditoDoCadastro; leadAberto?: boolean }

export interface NovoClienteProps {
	iniciais: string
	perfilHref?: string
	/** O Dono cadastra com o menu dele; o cliente vai para o corretor com menos clientes em atendimento. */
	doDono?: boolean
	valores: ValoresDoCadastro
	estado: EstadoDoCadastro
	/** Uma falha que não é de campo (rede, servidor), embaixo dos botões. */
	erro?: string
	aoMudar?: (campo: CampoDoCliente, valor: string) => void
	aoConsentir?: (marcado: boolean) => void
	aoCriar?: () => void
	aoCancelar?: () => void
	aoAbrirExistente?: () => void
	aoVoltar?: () => void
	aoAbrirLead?: () => void
	/** O lead sendo aberto agora: a linha gira e não aceita outro clique. */
	abrindoLead?: boolean
	aoRegistrarInteresse?: () => void
	aoAbrirCliente?: () => void
	aoCadastrarOutro?: () => void
	/** Com ela, o botão da navbar começa outro cadastro; sem ela, vem desabilitado (já se está no cadastro). */
	aoNovoCliente?: () => void
}

const QUANTOS = ['Nenhum', 'Um', 'Dois', 'Três', 'Quatro', 'Cinco']

/** Uma linha da coluna da direita: título, detalhe e o selo (A14 · Itens). Com ação, vira botão. */
export interface Passo {
	titulo: string
	detalhe: string
	selo: [TomSelo, string]
	aoClicar?: () => void
	/** A ação da linha em andamento: o anel gira no fim da linha e ela desliga. */
	carregando?: boolean
}

export function Passos({ passos }: { passos: Passo[] }) {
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
						aria-disabled={p.carregando || undefined}
						aria-busy={p.carregando || undefined}
						onClick={p.carregando ? undefined : p.aoClicar}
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

const ICONE_DO_CAMPO: Record<CampoDeTexto, LucideIcon> = {
	nome: User,
	cpf: IdCard,
	telefone: Phone,
	email: Mail,
}

const AJUDA: Partial<Record<CampoDeTexto, string>> = {
	cpf: 'Conferido contra a base antes de salvar.',
}

/**
 * B14 · Novo cliente (dKog9), com os estados da A14 (A14.1 a A14.6) e o B15 (TpWaq). O cliente que o
 * corretor cadastra nasce na carteira dele; o que o Dono cadastra (`doDono`) vai para o corretor com
 * menos clientes em atendimento. Em nenhum dos dois há responsável para escolher.
 */
export function NovoCliente(props: NovoClienteProps) {
	const { estado } = props
	const criando = estado.tipo === 'criando'
	const criado = estado.tipo === 'criado'
	const erros: Partial<Record<CampoComErro, ErroDoCampo>> = estado.tipo === 'invalido' ? estado.erros : {}
	// ao salvar com erro, o foco vai ao primeiro campo marcado (anexo B de 29/09, item 68)
	useFocoNoPrimeiroInvalido(
		[...Object.keys(erros), ...(estado.tipo === 'cpf-existente' ? ['cpf'] : [])].join(','),
	)

	const erroDoCampo = (campo: CampoDoCliente): string | undefined => {
		if (estado.tipo === 'cpf-existente' && campo === 'cpf') return 'Esse CPF já tem cadastro no Hub.'
		return erros[campo]?.mensagem
	}

	const campo = (nome: CampoDeTexto) => (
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
			case 'criado':
				if (estado.credito === 'BLOQUEADO')
					return (
						<Nota tom="warn" icone={ShieldAlert}>
							{props.doDono
								? 'Cliente criado, mas a consulta de crédito bloqueou a continuação. O lead abriu na fila do corretor.'
								: 'Cliente criado, mas a consulta de crédito bloqueou a continuação. O lead abriu na sua fila.'}
						</Nota>
					)
				if (estado.credito === 'FALHOU')
					return (
						<Nota tom="info" icone={Clock3}>
							Cliente criado. A consulta de crédito não respondeu a tempo e o Hub vai tentar de novo sozinho.
						</Nota>
					)
				return (
					<Nota tom="green" icone={CircleCheckBig}>
						{props.doDono
							? 'Cliente criado e já na carteira do corretor com menos clientes. O cadastro foi registrado na auditoria com o seu nome.'
							: 'Cliente criado e já na sua carteira. O cadastro foi registrado na auditoria com o seu nome.'}
					</Nota>
				)
			case 'criando':
				return (
					<Nota tom="info" icone={LoaderCircle}>
						Criando o cadastro e consultando o crédito. Não feche a tela — leva alguns segundos.
					</Nota>
				)
			default:
				return (
					<Nota icone={ShieldCheck}>
						{props.doDono
							? 'O cadastro e o consentimento entram na auditoria com o seu nome. O cliente vai para um corretor.'
							: 'O cadastro e o consentimento entram na auditoria com o seu nome. O cliente nasce na sua carteira.'}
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
						{ titulo: e.quando, detalhe: e.resumo, selo: ['info', e.etapa] },
					] satisfies Passo[],
					botoes: [
						{ rotulo: 'Abrir cliente', icone: ArrowRight, aoClicar: props.aoAbrirExistente },
						{ rotulo: 'Voltar ao formulário', aoClicar: props.aoVoltar },
					],
				}
			}
			case 'invalido':
				return {
					titulo: 'Corrija antes de salvar',
					subtitulo: 'Corrija para continuar',
					passos: (Object.entries(estado.erros) as [CampoComErro, ErroDoCampo][]).map(([c, e]) => ({
						titulo: ROTULO_DA_PENDENCIA[c],
						detalhe: e.pendencia,
						selo: ['danger', 'Erro'] as [TomSelo, string],
					})),
					botoes: [
						{ rotulo: 'Criar cliente', icone: UserPlus, aoClicar: props.aoCriar },
						{ rotulo: 'Cancelar', aoClicar: props.aoCancelar },
					],
				}
			case 'criado': {
				const credito: Passo | null =
					estado.credito === 'LIBERADO'
						? { titulo: 'Consulta de crédito', detalhe: 'Liberou a continuação', selo: ['green', 'Liberado'] }
						: estado.credito === 'BLOQUEADO'
							? {
									titulo: 'Consulta de crédito',
									detalhe: 'Bloqueou a continuação',
									selo: ['danger', 'Bloqueado'],
								}
							: estado.credito === 'FALHOU'
								? {
										titulo: 'Consulta de crédito',
										detalhe: 'Sem resposta do bureau. O Hub reconsulta sozinho.',
										selo: ['neutro', 'Na fila'],
									}
								: null
				// Bloqueado, o lead já nasceu na fila de quem é a carteira: não há o que oferecer.
				const seguintes: Passo[] =
					estado.credito === 'BLOQUEADO'
						? [
								{
									titulo: props.doDono ? 'Lead na fila do corretor' : 'Lead na sua fila',
									detalhe: props.doDono
										? 'A recuperação começa pelo corretor'
										: 'A recuperação começa por você',
									selo: ['warn', 'Aberto'],
								},
							]
						: [
								// Liberado ou sem resposta, o `AbrirLead` recusaria: só o cadastro sem consulta tem lead.
								...(ofereceAbrirLead(estado.credito, props.doDono)
									? [
											{
												titulo: 'Abrir um lead',
												detalhe: 'Para acompanhar no funil comercial',
												selo: estado.leadAberto ? ['green', 'Aberto'] : ['green', 'Sugerido'],
												aoClicar: estado.leadAberto ? undefined : props.aoAbrirLead,
												carregando: props.abrindoLead,
											} satisfies Passo,
										]
									: []),
								// O funil é do corretor: o Dono vê para onde o cliente foi, não registra interesse.
								props.doDono
									? {
											titulo: 'O corretor segue daqui',
											detalhe: 'O cliente foi para a carteira do corretor com menos clientes',
											selo: ['neutro', 'Distribuído'],
										}
									: {
											titulo: 'Registrar um interesse',
											detalhe: 'Quando o cliente já tem unidade em vista',
											selo: ['neutro', 'Opcional'],
											aoClicar: props.aoRegistrarInteresse,
										},
							]
				return {
					titulo: 'Próximos passos',
					subtitulo: 'O que dá para fazer agora',
					passos: credito ? [credito, ...seguintes] : seguintes,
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
						// O cliente do Dono vai ao corretor com menos clientes (`CadastrarCliente`), e o
						// `AbrirLead` é só do corretor: o Dono não lê a promessa de carteira nem de lead.
						...(props.doDono
							? [
									{
										titulo: 'Vai para um corretor',
										detalhe: 'O de menos clientes em atendimento fica com o cliente',
										selo: ['info-neutro', 'Automático'],
									} satisfies Passo,
								]
							: [
									{
										titulo: 'Entra na sua carteira',
										detalhe: 'Sem escolher responsável — quem cadastra fica com o cliente',
										selo: ['info-neutro', 'Automático'],
									} satisfies Passo,
									{
										titulo: 'Oferece abrir um lead',
										detalhe: 'Para acompanhar o cliente no funil comercial',
										selo: ['neutro', 'Opcional'],
									} satisfies Passo,
								]),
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
				iniciais: props.iniciais,
				perfilHref: props.perfilHref,
				areas: props.doDono ? AREAS_DO_DONO : AREAS_DO_CORRETOR,
				acao: props.aoNovoCliente
					? { rotulo: 'Novo cliente', icone: UserPlus, aoClicar: props.aoNovoCliente }
					: {
							rotulo: 'Novo cliente',
							icone: UserPlus,
							desabilitado: true,
							dica: 'Você já está no cadastro',
						},
			}}
		>
			<Cabecalho
				titulo={criado ? 'Cliente criado' : 'Novo cliente'}
				subtitulo={
					criado
						? `${props.valores.nome} · cadastro feito agora`
						: props.doDono
							? 'Cadastro manual · vai para o corretor com menos clientes'
							: 'Cadastro manual · Meus clientes · Corretor'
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
						<div className="dwhub-formulario-linha">
							{/* Task 57: no lugar da certidão de estado civil, que virou opcional. */}
							<CampoDeEscolha
								rotulo={ROTULO_DO_CAMPO.estadoCivil}
								icone={Users}
								vazio="Escolha o estado civil"
								opcoes={ESTADOS_CIVIS}
								erro={erroDoCampo('estadoCivil')}
								value={props.valores.estadoCivil}
								disabled={criando || criado}
								onChange={e => props.aoMudar?.('estadoCivil', e.target.value)}
							/>
						</div>
						<CampoDeConfirmacao
							rotulo={CONSENTIMENTO}
							marcado={props.valores.consentimento}
							erro={erros.consentimento?.mensagem}
							desabilitado={criando}
							aoMarcar={criado ? undefined : props.aoConsentir}
						/>
						{nota}
					</form>
				</Painel>
			</Colunas>
		</TelaHub>
	)
}
