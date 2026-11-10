import { Botao, BotaoLink } from '../ui/Botao'
import { CartaoDeDocumento } from '../ui/CartaoDeDocumento'
import { Apoio, Tela, Titulo } from '../ui/Tela'

/** O nome de cada tipo devolvido, como na 05I. O RG não chega aqui: devolvido, a jornada volta à 04A (R4). */
export const NOME_DO_DOCUMENTO: Record<string, string> = {
	CONTRACHEQUE: 'Contracheque',
	EXTRATO_BANCARIO: 'Extrato bancário',
	COMPROVANTE_RESIDENCIA: 'Comprovante de residência',
	RG_CPF: 'Documento de identidade',
}

/** O mesmo tipo pode voltar duas vezes (os dois contracheques): a chave é o tipo e a vez dele. */
function comChave(devolvidos: { tipo: string; motivo: string | null }[]) {
	const vezes = new Map<string, number>()
	return devolvidos.map(d => {
		const vez = (vezes.get(d.tipo) ?? 0) + 1
		vezes.set(d.tipo, vez)
		return { ...d, chave: `${d.tipo}-${vez}` }
	})
}

/** 05I · Documento devolvido (`CONNP`): um cartão por devolvido, com o motivo do corretor, e o "Reenviar". */
export function DocumentoDevolvido({
	devolvidos,
	aoReenviar,
	urlDoWhatsapp,
}: {
	devolvidos: { tipo: string; motivo: string | null }[]
	aoReenviar: () => void
	urlDoWhatsapp: string
}) {
	const titulo =
		devolvidos.length > 1 ? 'Alguns documentos precisam ser reenviados' : 'Um documento precisa ser reenviado'
	return (
		<Tela
			acoes={
				<>
					<Botao onClick={aoReenviar}>Reenviar</Botao>
					<BotaoLink href={urlDoWhatsapp} target="_blank" rel="noreferrer" variante="secundario">
						Falar com a DW
					</BotaoLink>
				</>
			}
		>
			<div className="flex flex-col gap-4.5 px-6 pt-14">
				<img
					src="/mascote/correspondente-papeis.png"
					alt=""
					width={342}
					height={220}
					className="h-55 w-full object-contain"
				/>
				<Titulo>{titulo}</Titulo>
				<Apoio>Veja o que precisa mudar e mande de novo. O resto da sua lista continua valendo.</Apoio>
				<div className="flex flex-col gap-3">
					{comChave(devolvidos).map(d => (
						<CartaoDeDocumento
							key={d.chave}
							nome={NOME_DO_DOCUMENTO[d.tipo] ?? d.tipo}
							situacao={d.motivo ?? 'Seu corretor explica o motivo.'}
							tom="devolvido"
						/>
					))}
				</div>
			</div>
		</Tela>
	)
}
