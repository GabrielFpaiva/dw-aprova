import type { Meta, StoryObj } from '@storybook/react-vite'

/** O quadro vazio do pen (390 × 844 com a barra de status): confere o decorator antes das telas das PRs D e E. */
const meta: Meta = { title: 'App/Quadro' }
export default meta

export const Vazio: StoryObj = { render: () => <div className="h-full bg-bg-warm" /> }
