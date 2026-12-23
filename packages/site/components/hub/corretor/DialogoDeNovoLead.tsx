import { Home, IdCard, Mail, Megaphone, Phone, User, UserPlus } from 'lucide-react'
import { type CampoDoLead, leadSemCpf, ORIGENS_DO_LEAD, type ValoresDoLead } from '@/lib/hub/cadastroDeLead'
import { OPCOES_DO_PRIMEIRO_IMOVEL } from '@/lib/hub/primeiroImovel'
import { AreaDeTexto } from '../AreaDeTexto'
import { Campo } from '../Campo'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Dialogo } from '../Dialogo'
import { LinkDeAcao } from '../LinkDeAcao'

export interface DialogoDeNovoLeadProps {
	/** Já mascarados (CPF e telefone), como quem liga os monta enquanto se digita. */
	valores: ValoresDoLead
	/** A mensagem de cada campo: a validação da tela ou o CPF repetido que a API recusou. */
	erros: Partial<Record<CampoDoLead, string>>
	/** O CPF é de um cliente da carteira: o diálogo oferece abrir o cliente em vez de repetir o cadastro. */
	aoAbrirExistente?: () => void
	enviando?: boolean
	/** O Gerente cadastra para a fila de leads dele, sem corretor (task 60): só o subtítulo muda. */
	doGerente?: boolean
	/** "Abrir o cliente" clicado, com a tela do cliente a caminho: o diálogo não fecha nem envia mais. */
	indo?: boolean
	/** O erro que não é de campo (a API fora, a sessão, a permissão). */
	erro?: string
	aoMudar?: (campo: CampoDoLead, valor: string) => void
	aoCancelar?: () => void
	aoCadastrar?: () => void
}

/**
 * B01 · Novo lead (task 18). O pen desenha só o botão verde da navbar (`xaHtp`, "Novo lead"), não o
 * diálogo: este é o mínimo coerente com os outros diálogos do Hub (`Dialogo`, campos da B14), até o
 * desenho chegar. Sem a caixa de autorização da consulta de crédito desde a task 58 (o Serasa saiu
 * do fluxo).
 *
 * Enquanto envia, os campos ficam `readOnly` (não `disabled`, que tiraria o foco de dentro do diálogo)
 * e o diálogo não fecha: o que se lê é o que foi enviado.
 */
export function DialogoDeNovoLead(props: DialogoDeNovoLeadProps) {
	const { valores, erros, enviando } = props
	const semCpf = leadSemCpf(valores)
	const campo = (nome: CampoDoLead) => ({
		value: valores[nome],
		erro: erros[nome],
		readOnly: enviando,
		onChange: (e: { target: { value: string } }) => props.aoMudar?.(nome, e.target.value),
	})
	return (
		<Dialogo
			topo={107}
			icone={UserPlus}
			tom="navy"
			titulo="Novo lead"
			subtitulo={
				props.doGerente
					? 'A pessoa entra na fila de leads, sem corretor, até ser enviada a um corretor'
					: 'A pessoa entra na sua carteira e aparece em Meus leads para o primeiro contato'
			}
			erro={props.erro}
			rolavel
			bloqueado={enviando || props.indo}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: 'Cadastrar lead',
				icone: UserPlus,
				carregando: enviando,
				aoClicar: props.indo ? undefined : props.aoCadastrar,
			}}
		>
			<Campo
				rotulo="Nome completo"
				icone={User}
				autoComplete="off"
				placeholder="Nome da pessoa"
				{...campo('nome')}
			/>
			{/* Opcional desde 04/11: no primeiro contato a pessoa só deixa o WhatsApp. */}
			<Campo
				rotulo="CPF (opcional)"
				icone={IdCard}
				inputMode="numeric"
				placeholder="000.000.000-00"
				{...campo('cpf')}
			/>
			{props.aoAbrirExistente ? (
				<LinkDeAcao aoClicar={props.aoAbrirExistente} carregando={props.indo}>
					Abrir o cliente
				</LinkDeAcao>
			) : null}
			<Campo
				rotulo="Telefone (WhatsApp)"
				icone={Phone}
				inputMode="tel"
				placeholder="(83) 9 0000-0000"
				{...campo('telefone')}
			/>
			{/* Sem CPF não há cliente: o e-mail e o primeiro imóvel moram nele, e esperam o CPF. */}
			{semCpf ? null : (
				<>
					<Campo
						rotulo="E-mail (opcional)"
						icone={Mail}
						inputMode="email"
						placeholder="nome@exemplo.com"
						{...campo('email')}
					/>
					{/* Task 84 (reunião de 08/10): obrigatório, como na A14; só fica registrado no cliente. */}
					<CampoDeEscolha
						rotulo="É o primeiro imóvel do cliente?"
						icone={Home}
						vazio="Escolha sim ou não"
						opcoes={OPCOES_DO_PRIMEIRO_IMOVEL}
						value={valores.primeiroImovel}
						erro={erros.primeiroImovel}
						disabled={enviando}
						onChange={e => props.aoMudar?.('primeiroImovel', e.target.value)}
					/>
				</>
			)}
			{/* De onde veio e o que o corretor anotou: opcionais (decisão do Gabriel, 30/09). */}
			<CampoDeEscolha
				rotulo="Origem (opcional)"
				icone={Megaphone}
				vazio="De onde a pessoa veio"
				opcoes={[...ORIGENS_DO_LEAD]}
				value={valores.origem}
				disabled={enviando}
				onChange={e => props.aoMudar?.('origem', e.target.value)}
			/>
			<AreaDeTexto
				rotulo="Observação (opcional)"
				altura={72}
				placeholder="O que a pessoa procura, melhor horário para ligar…"
				value={valores.observacao}
				readOnly={enviando}
				erro={erros.observacao}
				onChange={e => props.aoMudar?.('observacao', e.target.value)}
			/>
		</Dialogo>
	)
}
