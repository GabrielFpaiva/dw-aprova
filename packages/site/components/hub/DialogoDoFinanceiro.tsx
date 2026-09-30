import { Banknote, Calendar, CircleCheck, FileText, Hash, Landmark, Wallet } from 'lucide-react'
import { mascararData } from '@/lib/hub/envioAoBanco'
import {
	ACAO_DO_PASSO,
	type CampoDoRegistro,
	FORMA_DE_PAGAMENTO,
	FORMAS_DE_PAGAMENTO,
	type PassoDoFinanceiro,
	type RegistroDigitado,
} from '@/lib/hub/financeiro'
import { mascararDinheiro } from '@/lib/hub/rendaDeclarada'
import { Campo } from './Campo'
import { CampoDeEscolha } from './CampoDeEscolha'
import { Dialogo } from './Dialogo'

export interface DialogoDoFinanceiroProps {
	passo: PassoDoFinanceiro
	/** "Ana Paula Santos · Reserva do Vale · T2 · 704" */
	subtitulo: string
	digitado: RegistroDigitado
	salvando?: boolean
	/** O erro da validação, no campo que ele aponta. */
	erroNoCampo?: { campo: CampoDoRegistro; texto: string }
	/** O erro da API, acima do rodapé; o diálogo continua aberto. */
	erro?: string
	aoMudar?: (campo: CampoDoRegistro, valor: string) => void
	aoCancelar?: () => void
	aoSalvar?: () => void
}

const ICONE = { prefeitura: Landmark, nota: FileText, pagamento: Wallet, encerramento: CircleCheck }

const EXPLICACAO: Record<PassoDoFinanceiro, string> = {
	prefeitura: 'O dia em que a prefeitura pagou',
	nota: 'A nota que a DW emitiu depois do pagamento da prefeitura',
	pagamento: 'O dia, o valor e como o pagamento chegou',
	encerramento: 'Com o pagamento registrado, a venda sai da fila do financeiro',
}

const ROTULO_DA_DATA: Record<Exclude<PassoDoFinanceiro, 'encerramento'>, string> = {
	prefeitura: 'Data do pagamento da prefeitura',
	nota: 'Data de emissão',
	pagamento: 'Data do pagamento',
}

/**
 * O registro de uma etapa do financeiro (task 69), na fila e na A06: um diálogo por passo, na casca
 * do `Dialogo` compartilhado. O pen não desenha o financeiro (fica para a task 36); os campos são os
 * do `DialogoDeEnvio` da C02 (data mascarada, "nunca depois de hoje") e o valor com a máscara da renda.
 *
 * Sem `maxLength` nos campos: o nativo corta antes do trim (número) e antes da máscara (data e valor),
 * e quem conta é o `corpoDoRegistro` (revisar-pr, #129). Salvando, os campos ficam só de leitura (e
 * não `disabled`, que tiraria o foco do diálogo), e o diálogo não fecha.
 */
export function DialogoDoFinanceiro(props: DialogoDoFinanceiroProps) {
	const erroDe = (campo: CampoDoRegistro) =>
		props.erroNoCampo?.campo === campo ? props.erroNoCampo.texto : undefined
	const { passo } = props
	return (
		<Dialogo
			topo={107}
			icone={ICONE[passo]}
			tom={passo === 'encerramento' ? 'green' : 'navy'}
			titulo={ACAO_DO_PASSO[passo]}
			subtitulo={`${props.subtitulo} · ${EXPLICACAO[passo]}`}
			erro={props.erro}
			bloqueado={props.salvando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: passo === 'encerramento' ? 'Encerrar' : 'Registrar',
				icone: passo === 'encerramento' ? CircleCheck : ICONE[passo],
				carregando: props.salvando,
				aoClicar: props.aoSalvar,
			}}
		>
			{passo === 'encerramento' ? (
				<p className="dwhub-estado">
					A prefeitura pagou, a nota foi emitida e o pagamento chegou. Encerrar não se desfaz.
				</p>
			) : (
				<>
					{passo === 'nota' ? (
						<Campo
							rotulo="Número da nota"
							icone={Hash}
							placeholder="Como está impresso na nota"
							autoComplete="off"
							readOnly={props.salvando}
							erro={erroDe('numero')}
							value={props.digitado.numero}
							onChange={e => props.aoMudar?.('numero', e.target.value)}
						/>
					) : null}
					<Campo
						rotulo={ROTULO_DA_DATA[passo]}
						icone={Calendar}
						inputMode="numeric"
						placeholder="dd/mm/aaaa"
						readOnly={props.salvando}
						ajuda="Hoje ou qualquer dia antes; nunca depois de hoje"
						erro={erroDe('data')}
						value={props.digitado.data}
						onChange={e => props.aoMudar?.('data', mascararData(e.target.value))}
					/>
					{passo === 'nota' || passo === 'pagamento' ? (
						<Campo
							rotulo={passo === 'nota' ? 'Valor da nota' : 'Valor pago'}
							icone={Banknote}
							inputMode="decimal"
							placeholder="R$ 0,00"
							readOnly={props.salvando}
							erro={erroDe('valor')}
							value={props.digitado.valor}
							onChange={e => props.aoMudar?.('valor', mascararDinheiro(e.target.value))}
						/>
					) : null}
					{passo === 'pagamento' ? (
						<CampoDeEscolha
							rotulo="Forma de pagamento"
							icone={Wallet}
							vazio="Escolha"
							opcoes={FORMAS_DE_PAGAMENTO.map(forma => ({ valor: forma, rotulo: FORMA_DE_PAGAMENTO[forma] }))}
							erro={erroDe('forma')}
							value={props.digitado.forma}
							// só de leitura não existe no `<select>`: salvando, a troca é ignorada
							onChange={e => {
								if (!props.salvando) props.aoMudar?.('forma', e.target.value)
							}}
						/>
					) : null}
				</>
			)}
		</Dialogo>
	)
}
