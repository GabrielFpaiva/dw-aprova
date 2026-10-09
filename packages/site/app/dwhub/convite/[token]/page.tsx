'use client'

import { BadgeCheck, Check, IdCard, Lock, QrCode } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import type { ClipboardEvent, FormEvent, KeyboardEvent } from 'react'
import { use, useEffect, useRef, useState } from 'react'
import { IconeWhatsApp } from '@/components/hub/BotaoWhatsApp'
import { type AuthErrors, confirmarEnrollMfa, EXIGIR_2FA, entrar, iniciarEnrollMfa } from '@/lib/auth'
import { mascararCpf } from '@/lib/hub/cadastroDeCliente'
import { aceiteCompleto, dadosDoAceite, errosDoCorretor, mascararWhatsapp } from '@/lib/hub/conviteDeCorretor'
import { AuthLayout } from '../../components/AuthLayout'
import { aceitarConvite, type CodigoErroAceitarConvite } from './aceitar-convite'
import './convite.css'
import { mesmoEmail } from './mesmoEmail'

/**
 * Tela 04 · Convite — criar senha e ativar 2FA com QR.
 * docs/superpowers/specs/2026-09-18-telas-de-autenticacao-visual.md, secao "04 · Convite".
 *
 * O design (frame 16 do .pen) desenha isso como UMA tela so, senha e QR juntos — a spec
 * de tasks trata como 04a/04b separadas, mas a nota registrada no doc visual diz para
 * construir como uma tela so. Aqui isso vira um fluxo de 2 passos (`passo`) dentro da
 * mesma rota `/dwhub/convite/[token]`, sem rota separada para o QR.
 *
 * **Decisao: nome e e-mail no passo 1.** `AceitarConvite` (o usecase) nao devolve nem
 * recebe o nome ou o e-mail da pessoa antes do aceite — so o backend sabe quem e o convite
 * a partir do token, e nem isso volta na resposta (so `usuarioId`/`papel`). Mas depois que
 * a conta e criada, o passo 2 (enroll de MFA) exige sessao no Supabase, e abrir sessao
 * (`entrar()`, lib/auth/login.ts) pede e-mail + senha — a senha a gente tem (acabou de ser
 * criada), o e-mail nao.
 *
 * Das tres opcoes que a task deixou em aberto (query param, campo extra no formulario,
 * decodificar do token), escolhi **query param** (`?email=...`, e opcionalmente
 * `?nome=...` so para personalizar o titulo "Bem-vinda, {nome}"): o token e opaco (hash
 * comparado no backend, `hashDeToken`), entao nao da para decodificar nada dele; e pedir o
 * e-mail de novo no formulario iria contra o texto exato da tela no doc visual, que so lista
 * os campos "Nova senha" e "Confirmar senha". Quem gera o link do convite (o fluxo de
 * `ConvidarUsuario`, fora do escopo desta tela) ja sabe o e-mail e o nome de quem convidou —
 * cabe a ele montar a URL como
 * `/dwhub/convite/{token}?email={email}&nome={primeiroNome}`. Sem `email` na URL, o passo 1
 * ainda cria a conta normalmente, mas o passo 2 nao consegue abrir sessao sozinho: a pessoa
 * cai numa mensagem pedindo para entrar pela tela de login com a senha que acabou de criar.
 * Sem `nome`, o titulo cai para o generico "Crie sua senha".
 */

type Passo = 'senha' | 'mfa'

const MENSAGENS_ACEITAR_CONVITE: Record<CodigoErroAceitarConvite, string> = {
	CONVITE_NAO_ENCONTRADO:
		'Este convite não existe ou o link está incorreto. Confira o link recebido por e-mail ou peça um novo convite ao Gerente.',
	CONVITE_EXPIRADO: 'Este convite expirou. Peça ao Gerente da sua imobiliária para enviar um novo convite.',
	CONVITE_JA_UTILIZADO:
		'Este convite já foi utilizado. Se o seu acesso já existe, entre normalmente pelo login.',
	EMAIL_JA_CADASTRADO: 'Já existe uma conta com este e-mail. Em vez de aceitar o convite, faça login.',
	FALHA_NA_CONTA_DE_ACESSO: 'Não foi possível criar sua conta agora. Tente novamente em instantes.',
	DADOS_DO_CORRETOR_OBRIGATORIOS: 'Informe o CRECI, o WhatsApp e o CPF para criar o acesso.',
	WHATSAPP_OBRIGATORIO: 'Informe o seu WhatsApp com DDD para criar o acesso.',
	ENTRADA_INVALIDA: 'A senha precisa ter de 12 a 72 caracteres.',
	ERRO_INESPERADO: 'Algo deu errado do nosso lado. Tente novamente.',
	ERRO_DE_REDE: 'Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.',
}

const MENSAGENS_AUTH: Record<AuthErrors, string> = {
	CREDENCIAIS_INVALIDAS: 'E-mail ou senha não conferem.',
	EMAIL_NAO_CONFIRMADO: 'Seu e-mail ainda não foi confirmado.',
	CODIGO_MFA_INVALIDO: 'Código incorreto. Confira os 6 dígitos no aplicativo autenticador e tente de novo.',
	CODIGO_MFA_EXPIRADO: 'O código expirou. Veja o código atual no aplicativo autenticador e tente de novo.',
	FATOR_MFA_NAO_ENCONTRADO:
		'Não encontramos a verificação em duas etapas para a sua conta. Recarregue a página.',
	MFA_NAO_CONFIGURADO: 'Não foi possível concluir a entrada. Tente novamente.',
	MUITAS_TENTATIVAS: 'Muitas tentativas seguidas. Aguarde um instante antes de tentar de novo.',
	LINK_RECUPERACAO_EXPIRADO: 'Sua sessão expirou. Volte a abrir o link do convite recebido por e-mail.',
	SENHA_FRACA: 'Essa senha não atende aos requisitos mínimos. Tente uma senha diferente.',
	SENHA_IGUAL_A_ATUAL: 'A nova senha não pode ser igual à anterior.',
	SESSAO_AUSENTE: 'Sua sessão expirou. Volte a abrir o link do convite recebido por e-mail.',
	ERRO_DESCONHECIDO: 'Algo deu errado. Tente novamente.',
}

const TAMANHO_CODIGO = 6

interface PageProps {
	params: Promise<{ token: string }>
}

export default function ConvitePage({ params }: PageProps) {
	const { token } = use(params)
	const searchParams = useSearchParams()
	const router = useRouter()

	const email = searchParams.get('email')?.trim() || ''
	const nome = searchParams.get('nome')?.trim() || ''
	// só diz à tela se pede os dados do corretor; quem recusa a falta deles é a API (ver `aoSubmeterSenha`)
	const papel = searchParams.get('papel')

	const [passo, setPasso] = useState<Passo>('senha')

	// --- Passo 1: criar senha e confirmar email ---
	const [emailConfirm, setEmailConfirm] = useState('')
	const [emailConfirmAgain, setEmailConfirmAgain] = useState('')
	const [senha, setSenha] = useState('')
	const [confirmarSenha, setConfirmarSenha] = useState('')
	// CRECI, WhatsApp e CPF: o Gerente convida só com nome e e-mail, e o corretor informa o resto aqui. O
	// WhatsApp todo papel informa (task 92, reunião de 08/10).
	const [creci, setCreci] = useState('')
	const [whatsapp, setWhatsapp] = useState('')
	const [cpf, setCpf] = useState('')
	// o link sem `papel` (e-mail de antes) e a API pedindo os dados: a tela passa a pedi-los
	const [apiPediuDados, setApiPediuDados] = useState(false)
	const pedeDadosDoCorretor = papel === 'CORRETOR' || apiPediuDados
	const [carregandoSenha, setCarregandoSenha] = useState(false)
	const [erroSenha, setErroSenha] = useState<string | null>(null)
	// Sem e-mail na URL, a conta ainda e criada, mas nao da para abrir sessao sozinho — ver
	// nota de decisao no topo do arquivo.
	const [semSessaoAposCriar, setSemSessaoAposCriar] = useState(false)

	// --- Passo 2: QR do 2FA ---
	const [factorId, setFactorId] = useState<string | null>(null)
	const [qrCodeSvg, setQrCodeSvg] = useState<string | null>(null)
	const [carregandoQr, setCarregandoQr] = useState(false)
	const [erroQr, setErroQr] = useState<string | null>(null)
	const [digitos, setDigitos] = useState<string[]>(Array(TAMANHO_CODIGO).fill(''))
	const [carregandoMfa, setCarregandoMfa] = useState(false)
	const [erroMfa, setErroMfa] = useState<string | null>(null)
	const refsDigitos = useRef<Array<HTMLInputElement | null>>([])
	// Guarda se o enroll já foi tentado neste passo — não `carregandoQr` nem `factorId`, que
	// voltam a um valor "de novo tentável" quando a chamada falha e reentrariam no efeito a
	// cada falha, sem intervenção nenhuma da pessoa (loop de retry infinito contra o Supabase,
	// que limita a 10 fatores por conta — cada tentativa cria um fator `unverified` novo).
	const jaTentouEnrollRef = useRef(false)

	function tentarEnrollMfa() {
		setCarregandoQr(true)
		setErroQr(null)
		iniciarEnrollMfa()
			.then(resultado => {
				if (!resultado.sucesso) {
					setErroQr(MENSAGENS_AUTH[resultado.erro])
					return
				}
				setFactorId(resultado.factorId)
				setQrCodeSvg(resultado.qrCodeSvg)
			})
			.finally(() => setCarregandoQr(false))
	}

	// Assim que entra no passo 2, abre o enroll de MFA e busca o QR — uma vez só. Nova
	// tentativa só acontece se a pessoa clicar em "Tentar novamente" (abaixo), nunca sozinha.
	// biome-ignore lint/correctness/useExhaustiveDependencies: tentarEnrollMfa recriada a cada render entraria em loop com o próprio efeito se entrasse nas deps.
	useEffect(() => {
		if (passo !== 'mfa' || jaTentouEnrollRef.current) return
		jaTentouEnrollRef.current = true
		tentarEnrollMfa()
	}, [passo])

	async function aoSubmeterSenha(evento: FormEvent) {
		evento.preventDefault()
		setErroSenha(null)
		setSemSessaoAposCriar(false)

		if (email && (!mesmoEmail(emailConfirm, email) || !mesmoEmail(emailConfirmAgain, email))) {
			setErroSenha('Os e-mails digitados não conferem. Confira o e-mail recebido no convite.')
			return
		}

		if (senha.length < 12) {
			setErroSenha('A senha precisa ter pelo menos 12 caracteres.')
			return
		}
		// o teto da API (`AceitarConvite`), que é o do bcrypt no Auth: acima dele, a API recusava e a
		// tela dizia "pelo menos 12" a quem tinha digitado demais
		if (senha.length > 72) {
			setErroSenha('A senha pode ter no máximo 72 caracteres.')
			return
		}
		if (senha !== confirmarSenha) {
			setErroSenha('As senhas digitadas são diferentes.')
			return
		}

		const dados = { creci, whatsapp, cpf }
		if (!aceiteCompleto(pedeDadosDoCorretor, dados)) {
			if (!pedeDadosDoCorretor) {
				setErroSenha('Informe o seu WhatsApp com DDD.')
				return
			}
			const { creci: erroCreci, cpf: erroCpf } = errosDoCorretor(dados)
			setErroSenha(erroCreci ?? erroCpf ?? 'Informe o CRECI, o WhatsApp com DDD e um CPF válido.')
			return
		}

		setCarregandoSenha(true)
		try {
			const resultado = await aceitarConvite(token, senha, dadosDoAceite(pedeDadosDoCorretor, dados))
			if (!resultado.sucesso) {
				if (resultado.erro === 'DADOS_DO_CORRETOR_OBRIGATORIOS') setApiPediuDados(true)
				setErroSenha(MENSAGENS_ACEITAR_CONVITE[resultado.erro])
				return
			}

			// A conta foi criada. Sem e-mail, não dá para abrir sessão sozinho — ver nota de
			// decisão no topo do arquivo.
			if (!email) {
				setSemSessaoAposCriar(true)
				return
			}

			// `permitirSemMfa`: a conta acabou de nascer, sem fator TOTP nenhum ainda — é o
			// próprio propósito deste login, abrir sessão para o passo 2 fazer o enroll. Sem a
			// exceção, `entrar()` recusaria com MFA_NAO_CONFIGURADO exatamente aqui.
			const resultadoEntrar = await entrar({ email, senha }, { permitirSemMfa: true })
			if (!resultadoEntrar.sucesso) {
				// A conta existe, só o login automático falhou — não descarta o que foi criado,
				// só orienta a pessoa a entrar manualmente.
				setErroSenha(
					`Sua conta foi criada, mas não foi possível entrar automaticamente (${MENSAGENS_AUTH[resultadoEntrar.erro]}). Faça login com a senha que você acabou de criar para concluir o acesso.`,
				)
				return
			}

			if (!EXIGIR_2FA) {
				router.push('/dwhub')
				return
			}

			setPasso('mfa')
		} finally {
			setCarregandoSenha(false)
		}
	}

	function aoMudarDigito(indice: number, valor: string) {
		const limpo = valor.replace(/\D/g, '').slice(-1)
		setDigitos(atual => atual.map((d, i) => (i === indice ? limpo : d)))
		if (limpo && indice < TAMANHO_CODIGO - 1) {
			refsDigitos.current[indice + 1]?.focus()
		}
	}

	function aoColarDigitos(indice: number, evento: ClipboardEvent<HTMLInputElement>) {
		const colado = evento.clipboardData.getData('text').replace(/\D/g, '')
		if (!colado) return
		evento.preventDefault()
		setDigitos(atual => {
			const proximo = [...atual]
			for (let i = 0; i < colado.length && indice + i < TAMANHO_CODIGO; i++) {
				proximo[indice + i] = colado[i]
			}
			return proximo
		})
		const proximoFoco = Math.min(indice + colado.length, TAMANHO_CODIGO - 1)
		refsDigitos.current[proximoFoco]?.focus()
	}

	function aoTeclarDigito(indice: number, evento: KeyboardEvent<HTMLInputElement>) {
		if (evento.key === 'Backspace' && !digitos[indice] && indice > 0) {
			refsDigitos.current[indice - 1]?.focus()
		}
	}

	async function aoConfirmarMfa(evento: FormEvent) {
		evento.preventDefault()
		setErroMfa(null)

		const codigo = digitos.join('')
		if (codigo.length !== TAMANHO_CODIGO || !factorId) {
			setErroMfa('Informe os 6 dígitos do aplicativo autenticador.')
			return
		}

		setCarregandoMfa(true)
		try {
			const resultado = await confirmarEnrollMfa(codigo, factorId)
			if (!resultado.sucesso) {
				setErroMfa(MENSAGENS_AUTH[resultado.erro])
				return
			}
			router.push('/dwhub')
		} finally {
			setCarregandoMfa(false)
		}
	}

	const tituloLateral = 'Sua conta foi criada pelo Gerente.'
	const subtituloLateral = 'Cada pessoa tem o próprio login. Nada de conta compartilhada.'

	if (passo === 'senha') {
		return (
			<AuthLayout tituloLateral={tituloLateral} subtituloLateral={subtituloLateral}>
				<div className="dwhub-convite-copy">
					<h1>{nome ? `Bem-vindo(a), ${nome}` : 'Crie sua senha'}</h1>
					<p>Crie sua senha e ative a verificação em duas etapas para entrar.</p>
				</div>

				{semSessaoAposCriar ? (
					<div className="dwhub-convite-estado-vazio">
						<p>
							Sua conta foi criada com sucesso. Não foi possível abrir sua sessão automaticamente porque este
							link não veio com o seu e-mail — faça login com a senha que você acabou de criar para concluir a
							ativação da verificação em duas etapas.
						</p>
						<a className="dwhub-convite-botao" href="/dwhub/login" style={{ textDecoration: 'none' }}>
							Ir para o login
						</a>
					</div>
				) : (
					<form className="dwhub-convite-form" onSubmit={aoSubmeterSenha}>
						{email && (
							<>
								<div className="dwhub-convite-campo">
									<label htmlFor="confirmar-email">Confirmar e-mail</label>
									<div className="dwhub-convite-input-group" data-invalido={erroSenha ? 'true' : 'false'}>
										<input
											id="confirmar-email"
											type="email"
											autoComplete="email"
											value={emailConfirm}
											onChange={evento => setEmailConfirm(evento.target.value)}
											placeholder={email}
											required
										/>
									</div>
								</div>

								<div className="dwhub-convite-campo">
									<label htmlFor="confirmar-email-again">Confirmar e-mail novamente</label>
									<div className="dwhub-convite-input-group" data-invalido={erroSenha ? 'true' : 'false'}>
										<input
											id="confirmar-email-again"
											type="email"
											autoComplete="email"
											value={emailConfirmAgain}
											onChange={evento => setEmailConfirmAgain(evento.target.value)}
											placeholder={email}
											required
										/>
									</div>
								</div>
							</>
						)}

						{pedeDadosDoCorretor ? (
							<div className="dwhub-convite-campo">
								<label htmlFor="creci">CRECI</label>
								<div className="dwhub-convite-input-group" data-invalido={erroSenha ? 'true' : 'false'}>
									<span className="dwhub-convite-input-icone">
										<BadgeCheck size={18} />
									</span>
									<input
										id="creci"
										name="creci"
										autoComplete="off"
										placeholder="Ex.: CRECI-PB 12345-F"
										value={creci}
										onChange={evento => setCreci(evento.target.value)}
										required
									/>
								</div>
								<p className="dwhub-convite-ajuda">O número de inscrição, com a UF.</p>
							</div>
						) : null}

						<div className="dwhub-convite-campo">
							<label htmlFor="whatsapp">WhatsApp</label>
							<div className="dwhub-convite-input-group" data-invalido={erroSenha ? 'true' : 'false'}>
								<span className="dwhub-convite-input-icone">
									<IconeWhatsApp size={18} />
								</span>
								<input
									id="whatsapp"
									name="whatsapp"
									type="tel"
									inputMode="numeric"
									autoComplete="off"
									placeholder="(83) 9 9912-4477"
									value={whatsapp}
									onChange={evento => setWhatsapp(mascararWhatsapp(evento.target.value, whatsapp))}
									required
								/>
							</div>
							<p className="dwhub-convite-ajuda">
								Com DDD. É por ele que a equipe e os clientes falam com você.
							</p>
						</div>

						{pedeDadosDoCorretor ? (
							<div className="dwhub-convite-campo">
								<label htmlFor="cpf">CPF</label>
								<div className="dwhub-convite-input-group" data-invalido={erroSenha ? 'true' : 'false'}>
									<span className="dwhub-convite-input-icone">
										<IdCard size={18} />
									</span>
									<input
										id="cpf"
										name="cpf"
										inputMode="numeric"
										autoComplete="off"
										placeholder="000.000.000-00"
										value={cpf}
										onChange={evento => setCpf(mascararCpf(evento.target.value))}
										required
									/>
								</div>
								<p className="dwhub-convite-ajuda">Os 11 dígitos.</p>
							</div>
						) : null}

						<div className="dwhub-convite-campo">
							<label htmlFor="nova-senha">Nova senha</label>
							<div className="dwhub-convite-input-group" data-invalido={erroSenha ? 'true' : 'false'}>
								<span className="dwhub-convite-input-icone">
									<Lock size={18} />
								</span>
								<input
									id="nova-senha"
									name="nova-senha"
									type="password"
									autoComplete="new-password"
									value={senha}
									onChange={evento => setSenha(evento.target.value)}
									required
								/>
							</div>
							<p className="dwhub-convite-ajuda">Mínimo de 12 caracteres.</p>
						</div>

						<div className="dwhub-convite-campo">
							<label htmlFor="confirmar-senha">Confirmar senha</label>
							<div className="dwhub-convite-input-group" data-invalido={erroSenha ? 'true' : 'false'}>
								<span className="dwhub-convite-input-icone">
									<Lock size={18} />
								</span>
								<input
									id="confirmar-senha"
									name="confirmar-senha"
									type="password"
									autoComplete="new-password"
									value={confirmarSenha}
									onChange={evento => setConfirmarSenha(evento.target.value)}
									required
								/>
							</div>
						</div>

						{erroSenha ? (
							<div className="dwhub-convite-erro">
								<span className="dwhub-convite-erro-icone">
									<Lock size={14} />
								</span>
								<p className="dwhub-convite-erro-texto">{erroSenha}</p>
							</div>
						) : null}

						<button type="submit" className="dwhub-convite-botao" disabled={carregandoSenha}>
							<Check size={18} />
							{carregandoSenha ? 'Criando acesso…' : 'Criar acesso'}
						</button>
					</form>
				)}
			</AuthLayout>
		)
	}

	return (
		<AuthLayout tituloLateral={tituloLateral} subtituloLateral={subtituloLateral}>
			<div className="dwhub-convite-copy">
				<h1>{nome ? `Bem-vindo(a), ${nome}` : 'Crie sua senha'}</h1>
				<p>Crie sua senha e ative a verificação em duas etapas para entrar.</p>
			</div>

			<form className="dwhub-convite-form" onSubmit={aoConfirmarMfa}>
				<div className="dwhub-convite-cartao">
					<div className="dwhub-convite-cartao-cabecalho">
						<span className="dwhub-convite-cartao-icone">
							<QrCode size={18} />
						</span>
						<div>
							<p className="dwhub-convite-cartao-titulo">Verificação em duas etapas</p>
							<p className="dwhub-convite-cartao-detalhe">
								Leia o código no aplicativo autenticador do seu celular e informe os 6 dígitos no próximo
								passo.
							</p>
						</div>
					</div>

					<div className="dwhub-convite-qr">
						{qrCodeSvg ? (
							// `data.totp.qr_code` é uma data URI (data:image/svg+xml;...) pronta para
							// `src`, não markup de SVG solto — é o próprio exemplo da doc do supabase-js
							// (GoTrueMFAApi.enroll). Injetar com dangerouslySetInnerHTML renderizava a
							// URI como texto em vez do QR code escaneável.
							// biome-ignore lint/performance/noImgElement: data URI local, sem CDN do Next para otimizar.
							<img
								src={qrCodeSvg}
								alt="QR code para configurar o aplicativo autenticador"
								width={200}
								height={200}
							/>
						) : (
							<p className="dwhub-convite-ajuda">
								{/* no primeiro quadro o enroll ainda não começou: é espera, não erro */}
								{erroQr && !carregandoQr ? 'Não foi possível carregar o QR code.' : 'Gerando o código…'}
							</p>
						)}
					</div>
				</div>

				<div className="dwhub-convite-campo">
					<label htmlFor="digito-0">Código de 6 dígitos</label>
					<div className="dwhub-convite-digitos">
						{digitos.map((digito, indice) => (
							<input
								// biome-ignore lint/suspicious/noArrayIndexKey: posicao fixa de 6 caixas, nunca reordenada
								key={indice}
								id={`digito-${indice}`}
								ref={elemento => {
									refsDigitos.current[indice] = elemento
								}}
								className="dwhub-convite-digito"
								inputMode="numeric"
								maxLength={1}
								value={digito}
								disabled={carregandoMfa}
								onChange={evento => aoMudarDigito(indice, evento.target.value)}
								onKeyDown={evento => aoTeclarDigito(indice, evento)}
								onPaste={evento => aoColarDigitos(indice, evento)}
							/>
						))}
					</div>
				</div>

				{erroQr ? (
					<div className="dwhub-convite-erro">
						<span className="dwhub-convite-erro-icone">
							<QrCode size={14} />
						</span>
						<div>
							<p className="dwhub-convite-erro-texto">{erroQr}</p>
							<button
								type="button"
								className="dwhub-convite-tentar-novamente"
								disabled={carregandoQr}
								onClick={tentarEnrollMfa}
							>
								{carregandoQr ? 'Tentando…' : 'Tentar novamente'}
							</button>
						</div>
					</div>
				) : null}

				{erroMfa ? (
					<div className="dwhub-convite-erro">
						<span className="dwhub-convite-erro-icone">
							<Check size={14} />
						</span>
						<p className="dwhub-convite-erro-texto">{erroMfa}</p>
					</div>
				) : null}

				<button type="submit" className="dwhub-convite-botao" disabled={carregandoMfa || !factorId}>
					<Check size={18} />
					{carregandoMfa ? 'Confirmando…' : 'Confirmar e ativar'}
				</button>
			</form>
		</AuthLayout>
	)
}
