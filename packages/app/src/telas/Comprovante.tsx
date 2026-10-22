import { Camera, Drop, FolderOpen, Lightning, Phone, Receipt } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { CartaoDeDocumento } from '../ui/CartaoDeDocumento'
import { Dica } from '../ui/Dica'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { OpcaoGrande } from '../ui/OpcaoGrande'
import { ProgressoDosDocumentos } from '../ui/ProgressoDosDocumentos'
import { Apoio, Tela, Titulo } from '../ui/Tela'
import { PASSO_DA_PREAPROVACAO } from './PreAprovacaoIntro'

type Props = {
	progresso: { enviados: number; total: number }
	ocupado?: boolean
	erro?: string
	aoEnviarFoto: () => void
	aoEnviarArquivo: () => void
	aoVoltar: () => void
	/** Os `<input type="file">` escondidos dos dois envios. */
	campos?: ReactNode
	/**
	 * O aviso de quem não sabe a situação de agora (a jornada não pôde ser relida). Com ele, a foto e o arquivo ficam
	 * bloqueados: o comprovante pode já ter chegado.
	 */
	semSituacao?: ReactNode
}

/** 05E · Comprovante de residência (`tNssP`): o que serve, e o envio por foto ou por arquivo. */
export function Comprovante({
	progresso,
	ocupado = false,
	erro,
	aoEnviarFoto,
	aoEnviarArquivo,
	aoVoltar,
	campos,
	semSituacao,
}: Props) {
	const bloqueado = semSituacao !== undefined
	return (
		<Tela
			voltar={aoVoltar}
			passo={PASSO_DA_PREAPROVACAO}
			topo={<ProgressoDosDocumentos {...progresso} />}
			gapDasAcoes="gap-3.5"
			acoes={
				<>
					{semSituacao}
					{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
					<OpcaoGrande
						icone={Camera}
						titulo="Enviar foto"
						apoio="Tirar agora ou usar a galeria"
						ocupado={ocupado}
						andamento="Enviando…"
						bloqueado={bloqueado}
						aoTocar={aoEnviarFoto}
					/>
					<OpcaoGrande
						icone={FolderOpen}
						titulo="Enviar arquivo"
						apoio="Um PDF salvo no celular"
						ocupado={ocupado}
						andamento="Enviando…"
						bloqueado={bloqueado}
						aoTocar={aoEnviarArquivo}
					/>
				</>
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-3.5">
				<Titulo menor>Comprovante de residência</Titulo>
				<Apoio>Uma conta dos últimos três meses, com o seu endereço.</Apoio>
				<CartaoDeDocumento
					nome="Comprovante de residência"
					situacao="Com o seu nome e endereço"
					tom="falta"
					fim="nenhum"
				/>
				<h2 className="font-bold text-campo text-ink leading-item">Serve qualquer uma destas</h2>
				<div className="flex flex-col gap-2.5">
					<Dica icone={Drop}>Conta de água</Dica>
					<Dica icone={Lightning}>Conta de luz</Dica>
					<Dica icone={Phone}>Conta de telefone ou internet</Dica>
					<Dica icone={Receipt}>Contrato de aluguel registrado</Dica>
				</div>
				{campos}
			</div>
		</Tela>
	)
}
