import { useEffect, useRef, useState } from 'react'
import { Botao } from './Botao'

const CHAVE = 'dw.duda.apresentada'

/** Sem armazenamento, conta como vista: o aviso não volta a cada abertura. */
export function dudaJaApresentada(): boolean {
	try {
		return localStorage.getItem(CHAVE) === '1'
	} catch {
		return true
	}
}

function guardarApresentada(): void {
	try {
		localStorage.setItem(CHAVE, '1')
	} catch {
		// `dudaJaApresentada` já responde que sim
	}
}

/**
 * "Conheça a Duda": uma vez por aparelho, por cima do Explorar (pedido do Gabriel, 08/12). Qualquer saída conta como vista, até
 * o Esc e o voltar do Android, que o `<dialog>` fecha sozinho. Só apresenta: o aceite de mandar as mensagens à IA é da aba dela.
 */
export function ApresentacaoDaDuda({ aoConversar }: { aoConversar: () => void }) {
	const dialogo = useRef<HTMLDialogElement>(null)
	const [aberta, setAberta] = useState(() => !dudaJaApresentada())
	useEffect(() => {
		const d = dialogo.current
		if (!aberta || !d || d.open) return
		d.showModal()
		// no diálogo, e não no primeiro botão: o leitor de tela começa pelo título, e nenhum botão abre com o anel de foco
		d.focus()
	}, [aberta])
	if (!aberta) return null
	const fechar = () => {
		guardarApresentada()
		setAberta(false)
	}
	return (
		<dialog
			ref={dialogo}
			tabIndex={-1}
			aria-labelledby="duda-apresentacao"
			onClose={fechar}
			className="m-auto max-h-[90dvh] w-[calc(100%-48px)] max-w-85.5 overflow-y-auto rounded-dialogo bg-surface outline-none backdrop:bg-veu"
		>
			<div className="flex h-44 justify-center overflow-hidden bg-green-soft pt-4">
				<img src="/mascote/cliente-explorar.png" alt="" className="h-full object-contain object-bottom" />
			</div>
			<div className="flex flex-col gap-3 px-6 pt-5 pb-4">
				<h2 id="duda-apresentacao" className="font-bold text-ink text-titulo-do-dialogo">
					Oi, eu sou a Duda!
				</h2>
				<p className="text-apoio text-ink-soft">
					Sou a nova assistente de inteligência artificial da DW. Pergunte sobre os imóveis, o FGTS ou os
					documentos, e eu respondo na hora.
				</p>
				<Botao
					className="mt-2"
					onClick={() => {
						fechar()
						aoConversar()
					}}
				>
					Conversar com a Duda
				</Botao>
				<button type="button" onClick={fechar} className="h-12 font-bold text-corpo text-ink-soft">
					Agora não
				</button>
			</div>
		</dialog>
	)
}
