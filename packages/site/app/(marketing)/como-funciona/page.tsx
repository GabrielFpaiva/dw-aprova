import type { Metadata } from 'next'
import { Storytelling } from '@/components/como-funciona/Storytelling'

export const metadata: Metadata = {
	title: 'Como funciona — dwimoveisjp',
	description: 'Do CPF à chave: os três passos para sair do aluguel com o Minha Casa Minha Vida.',
}

export default function ComoFunciona() {
	return <Storytelling />
}
