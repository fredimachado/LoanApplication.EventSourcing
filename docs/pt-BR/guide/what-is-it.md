# O que é este exemplo?

::: tip Em resumo
Este exemplo é um setor de empréstimos de faz de conta, dentro de um banco, escrito em .NET. Os pedidos de empréstimo
chegam, recebem um score de crédito e terminam aprovados ou negados, pelo software ou por uma pessoa. Tudo o que
acontece com um pedido é guardado como uma lista de eventos, e essa lista só cresce. O exemplo existe para mostrar o que
esse jeito de guardar dados oferece e quanto ele custa.
:::

## Um setor de empréstimos com pastas de papel {#a-loan-desk-with-paper-folders}

Imagine um banco pequeno que trabalha com papel. Cada pedido de empréstimo tem a sua própria pasta.

1. Alguém pede um empréstimo e preenche um formulário com nome, endereço e valor. O formulário é a primeira folha de uma
   pasta nova, com data.
2. A pasta vai para a **mesa de crédito**. Uma pessoa ali calcula um score de crédito, um número que diz qual é a chance
   de esse solicitante devolver o dinheiro. Ela escreve o score numa folha nova, põe a data e a junta à pasta.
3. A pasta vai para a **mesa de decisão**. Score alto é aprovado. Score baixo é negado. Um score no meio precisa da
   avaliação de uma pessoa. Seja qual for o caso, a mesa junta à pasta uma folha com data dizendo isso.
4. A pasta que precisa de avaliação vai para um **analista de crédito**, quem no banco pesa o risco de um empréstimo.
   Essa pessoa lê a pasta, decide e junta a última folha: aprovado ou negado, quem decidiu e por quê.

O banco tem uma regra firme. A equipe só acrescenta folhas com data. Ninguém apaga nem substitui uma folha.

Essa regra faz a pasta valer mais do que a sua última página. Se alguém perguntar daqui a seis meses por que um pedido
foi negado, a resposta está na pasta: o score, a decisão, o motivo e as datas.

## A pasta em forma de software {#the-folder-as-software}

A maior parte dos softwares não funciona como a pasta. Eles mantêm uma linha por pedido numa tabela, e cada passo
sobrescreve a linha. A linha diz "Negado". Ela já não diz o que dizia antes, a menos que alguém tenha pensado em guardar
isso também.

Este exemplo funciona como a pasta. Uma folha é um **evento**, o registro guardado de algo que aconteceu. Uma pasta é um
**stream**, a lista ordenada de eventos de um pedido. Guardar eventos como o único registro da verdade se chama
[event sourcing](https://learn.microsoft.com/azure/architecture/patterns/event-sourcing).

Cada mesa é um programa separado:

| Programa | Mesa no banco | O que ele junta à pasta |
|---|---|---|
| **Automated Applicants** | As pessoas que pedem empréstimo | Quatro pedidos novos cada vez que roda |
| **Credit Check** | A mesa de crédito | Um score de crédito de 1 a 9 |
| **Decision Engine** | A mesa de decisão | Aprovado, negado ou "precisa de uma pessoa" |
| **Underwriting** | A mesa do analista de crédito | A decisão do próprio analista |

O Underwriting é uma aplicação web, e é a parte que você vê. Ele lista todos os pedidos, mostra os eventos de cada um e
tem o formulário em que você faz o papel do analista de crédito.

As pastas ficam no [KurrentDB](https://www.kurrent.io/), um banco de dados feito para guardar eventos. Antes ele se
chamava EventStoreDB, e alguns nomes no código ainda dizem isso.

## Para quem é {#who-it-is-for}

Você precisa conseguir ler um pouco de C#. Não precisa saber nada sobre eventos, streams ou KurrentDB. Cada página
começa pela ideia em palavras simples e só depois chega ao código, então você pode parar quando tiver o que procurava.

Se você já conhece event sourcing, leia a metade de baixo de cada página. É ali que estão as configurações exatas, as
condições de corrida e os prós e contras.

## O que você pode aprender com ele {#what-you-can-learn-from-it}

Cada ideia abaixo tem a sua própria página em **Conceitos**. Você ainda não precisa conhecer nenhuma delas.

- [Event sourcing](/pt-BR/concepts/event-sourcing): guardar tudo o que aconteceu em vez de só o estado mais recente.
- [Streams e a ordem dos eventos](/pt-BR/concepts/streams): como os eventos de um pedido ficam juntos e em ordem.
- [Serviços que reagem a eventos](/pt-BR/concepts/event-driven-services): programas que trabalham juntos sem chamar uns
  aos outros.
- [Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions) e
  [assinaturas catch-up](/pt-BR/concepts/catch-up-subscriptions): dois jeitos de ficar sabendo de eventos novos.
- [Modelos de leitura e projeções](/pt-BR/concepts/read-models): transformar uma lista de eventos numa página que as
  pessoas consigam usar.
- [Versões e conflitos](/pt-BR/concepts/concurrency): o que acontece quando dois analistas decidem no mesmo instante.
- [Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery): o que acontece quando um programa para no
  meio do caminho.
- [Atualizações ao vivo](/pt-BR/concepts/real-time): uma página que muda sozinha conforme os eventos chegam.

## O que ele não é {#what-it-is-not}

Isto é código de exemplo, escrito para ser lido e experimentado.

- **As pessoas são fictícias.** Os nomes, endereços e números de documento são inventados.
- **Os scores são sorteados.** O Credit Check escolhe um número de 1 a 9. Ele não olha para a pessoa nem para o valor,
  então o mesmo solicitante pode ser aprovado hoje e negado amanhã.
  [Chamar um birô de crédito de verdade](/pt-BR/beyond/real-credit-checks) trata do que uma consulta real precisaria.
- **Nenhum dinheiro se move.** A história termina na decisão. Nada paga um empréstimo nem o cobra de volta.
- **Não há login.** Qualquer pessoa que consiga abrir a aplicação web pode decidir um pedido e digitar qualquer nome
  como analista. [Segurança num sistema de verdade](/pt-BR/beyond/security) diz o que acrescentar primeiro.
- **Os dados são descartáveis.** Na sua máquina, o KurrentDB guarda os dados dentro de um contêiner sem armazenamento
  separado, então os pedidos somem quando esse contêiner é substituído. [Apague os dados](/pt-BR/operations/reset)
  explica quando isso acontece.

A ideia do exemplo vem do
[exemplo de pedido de empréstimo da Kurrent em Python](https://github.com/kurrent-io/samples/tree/main/LoanApplication/Python).

## Para onde ir agora {#where-to-go-next}

- [A visão geral](/pt-BR/guide/big-picture) mostra os programas e como eles se conectam.
- [Acompanhe um pedido](/pt-BR/guide/follow-an-application) leva um pedido da entrada até a decisão.
- Se você prefere experimentar primeiro, vá para [O que instalar](/pt-BR/run/prerequisites).
