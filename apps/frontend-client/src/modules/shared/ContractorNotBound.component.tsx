/* Copyright (c) 2026 Ada Technology. MIT License. */
type ContractorNotBoundProps = Readonly<{ title: string }>

export function ContractorNotBound({ title }: ContractorNotBoundProps) {
  return (
    <section className="page">
      <h1 className="page__title">{title}</h1>
      <p className="page__subtitle">
        Este usuário não está ligado a um contratante. Peça à transportadora para vincular o
        documento da sua empresa ao seu acesso.
      </p>
    </section>
  )
}
