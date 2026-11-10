import Link from 'next/link'
import { Escalona } from '@/components/motion/Escalona'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { CREDENCIAIS, WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'

/** O fecho navy da home: a chamada linha a linha, o botão e as credenciais em cascata. */
export function Fecho() {
	const { titulo, acao } = HOME.fecho
	return (
		<footer className="lp-fecho">
			<div className="lp-fecho-chamada">
				<RevelaLinhas texto={titulo} />
				<a className="btn btn-cta btn-pill" href={WHATSAPP}>
					{acao}
				</a>
			</div>
			<Escalona como="ul" className="lp-credenciais">
				{CREDENCIAIS.map(c => (
					<li key={c.termo}>{c.detalhe ? `${c.termo} ${c.detalhe}` : c.termo}</li>
				))}
			</Escalona>
			<Link className="lp-fecho-hub" href="/dwhub">
				DW Hub
			</Link>
		</footer>
	)
}
