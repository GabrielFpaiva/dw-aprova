import { Botao } from '../ui/Botao'
import { Apoio, Tela, Titulo } from '../ui/Tela'

/** 05J · Pré-aprovação recusada (`qRJer`): o "Ver detalhes" da faixa do 13 abre esta tela. */
export function PreAprovacaoRecusada({ aoVerImoveis }: { aoVerImoveis: () => void }) {
	return (
		<Tela acoes={<Botao onClick={aoVerImoveis}>Ver os imóveis</Botao>}>
			<div className="flex flex-col gap-4.5 px-6 pt-11">
				<img
					src="/mascote/correspondente-papeis.png"
					alt=""
					width={342}
					height={220}
					className="h-55 w-full object-contain"
				/>
				<Titulo>Por enquanto não conseguimos concluir a sua pré-aprovação</Titulo>
				<Apoio>Isso não é o fim. Sua corretora vai falar com você.</Apoio>
			</div>
		</Tela>
	)
}
