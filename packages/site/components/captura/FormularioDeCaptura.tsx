'use client'

import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react'
import { IconeZap } from '@/components/hero/icones'
import {
	type CampoDaCaptura,
	CONVERSA_DA_CAPTURA,
	CONVERSA_DIRETA,
	corpoDaCaptura,
	enviarCaptura,
	MENSAGEM_DO_RESULTADO,
	mascararWhatsApp,
	origemDaCaptura,
	seguirParaConversa,
	TEXTOS_DA_CAPTURA,
	TEXTOS_SEM_CONVERSA,
	type ValoresDaCaptura,
	validarCaptura,
} from '@/lib/captura'

type Etapa = 'pronto' | 'enviando' | 'recebido'

const VAZIO: ValoresDaCaptura = { nome: '', whatsapp: '' }

/**
 * O formulário da página de captura (task 61). A regra toda mora em `lib/captura.ts`; aqui fica o
 * estado da tela.
 *
 * - **Sem JavaScript, não envia.** Um `<form>` sem hidratar faria GET na própria página, com nome e
 *   WhatsApp no endereço (histórico, logs, a Analytics). Por isso o `method="post"` e o botão desligado
 *   até hidratar; o link direto ao WhatsApp, embaixo, funciona sem JavaScript.
 * - **Um envio por vez.** O `ref` segura o duplo clique (o estado do React ainda não mudou no segundo);
 *   depois do 201 o formulário não envia de novo (a API também devolveria o mesmo lead). Em andamento, o
 *   botão fica `aria-disabled` e não `disabled`, para o foco de quem usa teclado não cair no começo da
 *   página; os campos ficam só de leitura, para o que está na tela ser o que foi enviado.
 * - **Depois do 201**, os campos esvaziam antes de a página sair para o `wa.me`, e a mensagem de lá não
 *   leva nome nem telefone.
 */
export function FormularioDeCaptura({
	aoReceber,
	campanha = false,
	campanhaDoLead,
	semConversa,
}: {
	aoReceber?: () => Promise<void>
	campanha?: boolean
	campanhaDoLead?: string
	/** Não abre o WhatsApp depois do 201: quem embute o formulário cuida do desfecho. */
	semConversa?: boolean
} = {}) {
	const [valores, setValores] = useState<ValoresDaCaptura>(VAZIO)
	const [erros, setErros] = useState<Partial<Record<CampoDaCaptura, string>>>({})
	const [etapa, setEtapa] = useState<Etapa>('pronto')
	const [falha, setFalha] = useState<string>()
	const [hidratado, setHidratado] = useState(false)
	const textos = semConversa ? { ...TEXTOS_DA_CAPTURA, ...TEXTOS_SEM_CONVERSA } : TEXTOS_DA_CAPTURA
	const ocupado = useRef(false)
	const campoNome = useRef<HTMLInputElement>(null)
	const campoWhatsapp = useRef<HTMLInputElement>(null)

	useEffect(() => setHidratado(true), [])

	const mudar = (campo: CampoDaCaptura) => (e: ChangeEvent<HTMLInputElement>) => {
		const valor = campo === 'whatsapp' ? mascararWhatsApp(e.target.value) : e.target.value
		const novos = { ...valores, [campo]: valor }
		setValores(novos)
		// o erro do campo some quando ele fica certo, e não muda de texto enquanto se digita
		if (erros[campo] && !validarCaptura(novos)[campo]) setErros(atual => ({ ...atual, [campo]: undefined }))
	}

	async function enviar(e: FormEvent<HTMLFormElement>) {
		e.preventDefault()
		if (ocupado.current) return
		const encontrados = validarCaptura(valores)
		setErros(encontrados)
		if (encontrados.nome) return campoNome.current?.focus()
		if (encontrados.whatsapp) return campoWhatsapp.current?.focus()

		ocupado.current = true
		setEtapa('enviando')
		setFalha(undefined)
		const resultado = await enviarCaptura(
			corpoDaCaptura(valores, origemDaCaptura(window.location.href), campanhaDoLead),
		)
		if (resultado === 'recebido') {
			setValores(VAZIO)
			setEtapa('recebido')
			// Medição nunca pode impedir o contato já gravado de seguir ao WhatsApp.
			try {
				await aoReceber?.()
			} catch {
				// Bloqueador de anúncios ou falha da Meta não é falha de cadastro.
			}
			if (seguirParaConversa(semConversa)) window.location.assign(CONVERSA_DA_CAPTURA)
			return
		}
		ocupado.current = false
		setEtapa('pronto')
		setFalha(MENSAGEM_DO_RESULTADO[resultado])
	}

	if (etapa === 'recebido') {
		return (
			<div className="captura-cartao captura-recebido">
				<p role="status">{textos.recebido}</p>
				<a className="btn btn-cta" href={CONVERSA_DA_CAPTURA}>
					<IconeZap tamanho={20} />
					{TEXTOS_DA_CAPTURA.abrirDeNovo}
				</a>
			</div>
		)
	}

	const enviando = etapa === 'enviando'

	return (
		<div className="captura-cartao">
			{campanha && (
				<div className="campanha-form-intro">
					<span className="campanha-etiqueta">SEU PRIMEIRO PASSO</span>
					<h2 id="campanha-form-titulo">Vamos encontrar seu apê?</h2>
					<p>Só seu nome e WhatsApp. A conversa continua por lá.</p>
				</div>
			)}
			<form
				method="post"
				noValidate
				onSubmit={enviar}
				aria-labelledby={campanha ? 'campanha-form-titulo' : 'captura-titulo'}
				aria-busy={enviando || undefined}
			>
				<div className="captura-campo">
					<label htmlFor="captura-nome">Seu nome</label>
					<input
						ref={campoNome}
						id="captura-nome"
						name="nome"
						type="text"
						autoComplete="name"
						autoCapitalize="words"
						placeholder={campanha ? 'Como podemos chamar você?' : undefined}
						required
						readOnly={enviando}
						value={valores.nome}
						onChange={mudar('nome')}
						aria-invalid={erros.nome ? true : undefined}
						aria-describedby={erros.nome ? 'captura-nome-erro' : undefined}
					/>
					{erros.nome && (
						<p id="captura-nome-erro" className="captura-erro">
							{erros.nome}
						</p>
					)}
				</div>

				<div className="captura-campo">
					<label htmlFor="captura-whatsapp">WhatsApp com DDD</label>
					<input
						ref={campoWhatsapp}
						id="captura-whatsapp"
						name="whatsapp"
						type="tel"
						inputMode="tel"
						autoComplete="tel"
						placeholder="(83) 9 9999-9999"
						required
						readOnly={enviando}
						value={valores.whatsapp}
						onChange={mudar('whatsapp')}
						aria-invalid={erros.whatsapp ? true : undefined}
						aria-describedby={erros.whatsapp ? 'captura-whatsapp-erro' : undefined}
					/>
					{erros.whatsapp && (
						<p id="captura-whatsapp-erro" className="captura-erro">
							{erros.whatsapp}
						</p>
					)}
				</div>

				{falha && (
					<div className="captura-falha" role="alert">
						<p>{falha}</p>
					</div>
				)}

				<button
					className="btn btn-cta captura-enviar"
					type="submit"
					disabled={!hidratado}
					aria-disabled={enviando || undefined}
				>
					<IconeZap tamanho={20} />
					{enviando ? textos.enviando : textos.acao}
				</button>

				<p className="captura-aviso">
					{TEXTOS_DA_CAPTURA.aviso}
					{campanha && (
						<>
							{' '}
							<a href="#privacidade">Como usamos seus dados</a>.
						</>
					)}
				</p>
			</form>

			{(!campanha || falha) && (
				<a className="captura-direto" href={CONVERSA_DIRETA}>
					{TEXTOS_DA_CAPTURA.direto}
				</a>
			)}
			{campanha && (
				<noscript>
					Ative o JavaScript para cadastrar seu contato ou{' '}
					<a href={CONVERSA_DIRETA}>converse com a DW no WhatsApp</a>.
				</noscript>
			)}
		</div>
	)
}
