---
layout: home

hero:
  name: Loan Application
  text: Aprenda event sourcing acompanhando um pedido de empréstimo
  tagline: Um pequeno setor de empréstimos feito com .NET. Cada pedido recebe um score de crédito e uma decisão, e cada passo é guardado como um evento que ninguém apaga nem substitui.
  image:
    src: /logo.svg
    alt: Logo do Loan Application, uma folha de papel com uma marca de visto
  actions:
    - theme: brand
      text: Comece aqui
      link: /pt-BR/guide/what-is-it
    - theme: alt
      text: Rode na sua máquina
      link: /pt-BR/run/prerequisites
    - theme: alt
      text: Ver no GitHub
      link: https://github.com/fredimachado/LoanApplication.EventSourcing

features:
  - title: 1. Comece aqui
    details: O que é o exemplo, os quatro programas que o compõem e um pedido acompanhado da entrada até a decisão. Ainda sem código.
    link: /pt-BR/guide/what-is-it
    linkText: Leia a visão geral
  - title: 2. Rode o exemplo
    details: Instale as ferramentas, suba tudo com um comando, envie um pedido e decida outro você mesmo.
    link: /pt-BR/run/prerequisites
    linkText: Coloque para rodar
  - title: 3. Aprenda as ideias
    details: Event sourcing, streams, assinaturas, modelos de leitura e conflitos, cada um explicado do zero e depois mostrado no código do exemplo.
    link: /pt-BR/concepts/event-sourcing
    linkText: Leia os conceitos
  - title: 4. Conheça cada serviço a fundo
    details: Automated Applicants, Credit Check, Decision Engine e a aplicação web Underwriting, passo a passo, com links para o código.
    link: /pt-BR/services/automated-applicants
    linkText: Explore os serviços
  - title: Quando algo dá errado
    details: O que acontece quando um worker ou o KurrentDB para, o que é um evento estacionado e como recomeçar sem dados.
    link: /pt-BR/operations/failures
    linkText: Leia sobre falhas
  - title: Referência
    details: Cada evento, endpoint, configuração e porta, o mapa de pastas e um glossário com os termos deste site.
    link: /pt-BR/reference/glossary
    linkText: Abra a referência
---

## Como este site está organizado {#how-this-site-is-organized}

O site vai do simples ao detalhado. Você pode parar em qualquer nível.

1. **Comece aqui** explica o que o exemplo faz em palavras do dia a dia. Se você for ler só quatro páginas, leia essas.
2. **Rode o exemplo** coloca o setor de empréstimos para rodar no seu computador, para você testar cada ideia enquanto
   lê sobre ela.
3. **Conceitos** ensina uma ideia por página. Cada página começa pela ideia em geral e depois mostra como o exemplo a
   usa.
4. **Os serviços** e **Referência** descrevem o código de verdade: cada programa, evento, endpoint e configuração.
5. **Quando algo dá errado** mostra o que o exemplo faz quando uma parte falha e como você se recupera.
6. **Além deste exemplo** trata do que o exemplo deixa de fora e um sistema de verdade precisa, de mudar eventos com
   segurança a backups e dados pessoais. **Como contribuir** mostra como rodar as verificações e alterar o exemplo ou
   este site.

Palavras que talvez você não conheça têm um link na primeira vez que aparecem numa página. O
[glossário](/pt-BR/reference/glossary) reúne todas elas num só lugar.

Alguns diagramas são mais largos que a página e encolhem para caber. Clique em um para ver no tamanho real, e clique de
novo ou aperte Escape para fechar.

## Leia como livro {#read-it-as-a-book}

As páginas deste site também estão num livro em PDF, organizado para ser lido do começo ao fim, com sumário, números de
página e links entre os capítulos. Baixe a versão mais recente:

- [Loan Application, em português do Brasil (PDF)](https://github.com/fredimachado/LoanApplication.EventSourcing/releases/latest/download/LoanApplication-pt-BR.pdf)
- [Loan Application, em inglês (PDF)](https://github.com/fredimachado/LoanApplication.EventSourcing/releases/latest/download/LoanApplication-en.pdf)

O site é sempre o mais novo. O livro é publicado a partir dele de tempos em tempos, e a página de créditos diz qual
versão você tem.

## Todos os pedidos numa página {#every-application-on-one-page}

![A página Applications da aplicação web Underwriting: quatro quadros de resumo, filtros por status e uma lista de pedidos com valores, scores de crédito, status e decisões](/images/applications.png)

Esta é a aplicação web do exemplo. Ela não mantém uma tabela de pedidos num banco de dados. Ela lê os eventos guardados
e monta a lista a partir deles. [Acompanhe um pedido](/pt-BR/guide/follow-an-application) mostra como uma linha chega
ali.
