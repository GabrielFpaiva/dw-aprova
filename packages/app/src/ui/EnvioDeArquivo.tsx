import { UploadSimple } from '@phosphor-icons/react'
import { useMutation } from '@tanstack/react-query'
import { type ReactNode, useRef, useState } from 'react'
import { ErroDaApi } from '../api/erros'
import { useAcaoUnica } from '../lib/acaoUnica'
import { enviarArquivo, type FuncoesDeEnvio, mensagemDoEnvio } from '../lib/envio'
import { LinhaDeErro } from './LinhaDeErro'

/** Foto ou PDF. A galeria e o arraste passam por cima disto; quem confere de verdade é o `enviarArquivo`. */
export const ARQUIVOS_ACEITOS = 'image/*,application/pdf'

type OpcoesDoEnvio = {
	funcoes: FuncoesDeEnvio
	aoConcluir: () => void
	/** O limite vigente (G05), quando a tela o recebe da API: barra o arquivo grande antes de enviar. */
	limiteMb?: number
	aceitar?: string
	/**
	 * Depois do texto na linha, quem usa pode reagir ao erro (a 31-E relê a lista no `TIPO_NAO_EXIGIDO` e volta à
	 * Minha compra no `NEGOCIACAO_NAO_ENCONTRADA`). Não é chamado na sessão que caiu: essa vai à abertura.
	 */
	aoErro?: (erro: unknown) => void
	/**
	 * A tela não sabe a situação de agora (a releitura falhou): nada de envio novo, nem pelo toque nem pelo arquivo que
	 * chegue ao campo. O envio que já está no ar segue.
	 */
	bloqueado?: boolean
}

/**
 * O envio de um arquivo, para qualquer desenho de controle (task 29, frente 4; a task 31 reusa na segunda leva).
 *
 * - **Um envio por vez:** a trava síncrona do `useAcaoUnica` segura o segundo toque no mesmo tick (o `isPending` do
 *   `useMutation` só muda no render seguinte).
 * - **A sessão que caiu** sai pelo `useMutation`: o `MutationCache` do app leva à abertura com o aviso (revisão do
 *   plano, J5), e aqui não aparece erro nenhum.
 * - **O erro** é o texto do código (`mensagemDoEnvio`), nunca um "Tente de novo" para o que não passa tentando.
 *
 * `campo` é o `<input type="file">` escondido, que quem usa põe na árvore; `escolher` o abre (câmera ou galeria: sem
 * `capture`, a pessoa escolhe).
 */
export function useEnvioDeArquivo({
	funcoes,
	aoConcluir,
	limiteMb,
	aceitar = ARQUIVOS_ACEITOS,
	aoErro,
	bloqueado = false,
}: OpcoesDoEnvio) {
	const entrada = useRef<HTMLInputElement>(null)
	const [erro, setErro] = useState<string>()
	const envio = useMutation({
		mutationFn: (arquivo: File) => enviarArquivo(arquivo, { ...funcoes, limiteMb }),
	})
	const acao = useAcaoUnica(async (arquivo: File) => {
		setErro(undefined)
		try {
			await envio.mutateAsync(arquivo)
		} catch (e) {
			if (!(e instanceof ErroDaApi && e.codigo === 'SESSAO_INVALIDA')) {
				setErro(mensagemDoEnvio(e, limiteMb))
				aoErro?.(e)
			}
			return
		}
		aoConcluir()
	})
	const campo = (
		<input
			ref={entrada}
			type="file"
			accept={aceitar}
			tabIndex={-1}
			aria-hidden="true"
			className="sr-only"
			onChange={e => {
				const arquivo = e.target.files?.[0]
				e.target.value = ''
				if (arquivo && !bloqueado) void acao.executar(arquivo)
			}}
		/>
	)
	const escolher = () => {
		if (!acao.ocupado && !bloqueado) entrada.current?.click()
	}
	return { escolher, ocupado: acao.ocupado, erro, campo }
}

/** O desenho do controle, sem estado: as stories mostram cada um. */
export function AcaoDeEnvio({
	rotulo,
	ocupado = false,
	erro,
	aoTocar,
	children,
}: {
	rotulo: string
	ocupado?: boolean
	erro?: string
	aoTocar: () => void
	children?: ReactNode
}) {
	return (
		<div className="flex flex-col gap-2">
			<button
				type="button"
				aria-busy={ocupado || undefined}
				onClick={() => {
					if (!ocupado) aoTocar()
				}}
				className="flex items-center gap-1.5 self-start font-bold text-corpo text-navy aria-busy:opacity-70"
			>
				<UploadSimple weight="bold" size={18} aria-hidden="true" />
				{ocupado ? 'Enviando…' : rotulo}
			</button>
			{children}
			{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
		</div>
	)
}

/**
 * O botão de envio de um documento: "Enviar" (ou o `rotulo` de quem usa, como "Enviar de novo"), o progresso e o erro.
 * Recebe as funções de iniciar e confirmar: a primeira leva da 29 e a segunda leva da 31 passam as suas rotas.
 */
export function EnvioDeArquivo({ rotulo, ...opcoes }: OpcoesDoEnvio & { rotulo: string }) {
	const envio = useEnvioDeArquivo(opcoes)
	return (
		<AcaoDeEnvio rotulo={rotulo} ocupado={envio.ocupado} erro={envio.erro} aoTocar={envio.escolher}>
			{envio.campo}
		</AcaoDeEnvio>
	)
}
