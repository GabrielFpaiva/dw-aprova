import { Check, Phone } from 'lucide-react'
import type { ReactNode } from 'react'
import { somenteDigitos } from '@/lib/hub/cadastroDeCliente'
import { mascararWhatsapp } from '@/lib/hub/conviteDeCorretor'
import { Botao } from '../Botao'
import { BotaoWhatsApp } from '../BotaoWhatsApp'
import { CabecalhoEntidade } from '../CabecalhoEntidade'
import { Campo } from '../Campo'
import { ListaDados } from '../ListaDados'
import type { AreaHub } from '../Navbar'
import { Painel } from '../Painel'
import { Selo } from '../Selo'
import { TelaHub } from '../TelaHub'

export interface MeuPerfilProps {
	iniciais: string
	/** O menu de quem abre: a tela é de todo papel interno. */
	areas?: AreaHub[]
	nome: string
	email: string
	/** Já legível ("Correspondente"). */
	papel: string
	ativo: boolean
	/** O que está no campo, com a máscara. */
	whatsapp: string
	/** O número gravado, só dígitos; nulo para quem ainda não informou. */
	salvo?: string | null
	salvando?: boolean
	erro?: string
	aoMudarWhatsapp?: (valor: string) => void
	aoSalvar?: () => void
	/** A troca de senha (`Seguranca`): a conectada cuida do estado dela. */
	seguranca: ReactNode
	/** Só do corretor: o CRECI e o CPF já mascarado pela API. Ausente nos outros papéis. */
	dadosProfissionais?: { creci: string | null; cpf: string | null }
	/** Os números do papel, já em texto ("—" quando a leitura falhou). Ausente no papel sem carteira (o financeiro). */
	carteira?: { rotulo: string; valor: string }[]
	/** Os alertas por e-mail (antes a G04, em `/dwhub/alertas`), com o salvar deles. */
	preferencias?: ReactNode
	/** O rodízio da esteira automática dos leads (08/12/2026): do corretor e da gerente. */
	rodizio?: ReactNode
}

/** Com DDD: o `TelefoneSchema` da API pede 10 ou 11 dígitos (a máscara não deixa passar de 11). */
export function whatsappDoPerfilCompleto(valor: string): boolean {
	return somenteDigitos(valor).length >= 10
}

/**
 * Meu perfil (task 92; redesenho da task 124, layout A): o cabeçalho de quem é, e os blocos em grade de duas colunas
 * (uma no celular, na ordem do HTML): Contato, Segurança, Dados profissionais, Minha carteira e Preferências. O pen
 * não desenha a tela.
 */
export function MeuPerfil(props: MeuPerfilProps) {
	const pronto = whatsappDoPerfilCompleto(props.whatsapp) && somenteDigitos(props.whatsapp) !== props.salvo
	return (
		<TelaHub navbar={{ ativa: 'visao-geral', areas: props.areas, iniciais: props.iniciais }}>
			<CabecalhoEntidade
				iniciais={props.iniciais}
				nome={props.nome}
				selo={props.ativo ? <Selo tom="green">Ativa</Selo> : null}
				dados={`${props.email} · ${props.papel}`}
			/>
			<div className="dwhub-perfil-blocos">
				<Painel titulo="Contato" subtitulo="O contato rápido da equipe e dos clientes com você">
					<div className="dwhub-painel-formulario">
						<Campo
							rotulo="WhatsApp"
							icone={Phone}
							type="tel"
							inputMode="numeric"
							autoComplete="tel-national"
							placeholder="(83) 9 9912-4477"
							ajuda="Com DDD. Não é obrigatório, mas sem ele ninguém fala com você pelo Hub."
							value={props.whatsapp}
							readOnly={props.salvando}
							// a máscara do aceite do convite: tira o 55 de quem cola o número copiado do WhatsApp (review da #221)
							onChange={e => props.aoMudarWhatsapp?.(mascararWhatsapp(e.target.value, props.whatsapp))}
						/>
						{props.salvo ? (
							<p className="dwhub-dialogo-explicacao">
								Gravado: <BotaoWhatsApp telefone={props.salvo} forma="link" />
							</p>
						) : null}
						{props.erro ? (
							<p className="dwhub-erro" role="alert">
								{props.erro}
							</p>
						) : null}
						<Botao
							variante="primario"
							icone={Check}
							// o andamento vai no `carregando`, não no `desabilitado`: o botão desligado perderia o foco
							desabilitado={!pronto && !props.salvando}
							carregando={props.salvando}
							aoClicar={props.aoSalvar}
						>
							{props.salvando ? 'Salvando…' : 'Salvar WhatsApp'}
						</Botao>
					</div>
				</Painel>
				{props.seguranca}
				{props.dadosProfissionais ? (
					<Painel titulo="Dados profissionais" subtitulo="Quem muda é o Gerente">
						<ListaDados
							dados={[
								{ rotulo: 'CRECI', valor: props.dadosProfissionais.creci ?? 'Não informado' },
								{ rotulo: 'CPF', valor: props.dadosProfissionais.cpf ?? 'Não informado' },
							]}
						/>
					</Painel>
				) : null}
				{props.carteira ? (
					<Painel titulo="Minha carteira" subtitulo="O que está com você agora">
						<ListaDados dados={props.carteira} />
					</Painel>
				) : null}
				{props.rodizio}
				{props.preferencias}
			</div>
		</TelaHub>
	)
}
