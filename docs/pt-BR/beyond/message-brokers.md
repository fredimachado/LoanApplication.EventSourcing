# Quando usar um message broker

::: tip Em resumo
Os quatro programas deste exemplo conversam por um único event store compartilhado. É uma boa escolha para um sistema
pequeno que pertence a uma equipe só. Deixa de ser quando outra equipe ou outro sistema quer saber o que aconteceu. Aí
você publica mensagens separadas por um message broker e mantém os seus eventos privados. Esta página mostra onde fica
essa linha e como cruzá-la.
:::

## A sala do arquivo e o correio {#the-filing-room-and-the-post}

Dentro do setor de empréstimos, todos podem entrar na sala do arquivo e ler qualquer pasta. Eles conhecem os formulários,
porque os criaram juntos.

Um dia, o setor de pagamentos precisa saber quais empréstimos foram aprovados. Você poderia dar a ele uma chave da sala
do arquivo. Então ele leria todas as pastas, veria todos os documentos de identidade e reclamaria sempre que você mudasse um
formulário. Ou você poderia mandar uma carta por empréstimo aprovado, só com o que ele precisa: referência, valor, data. A
carta vai pelo correio, e você reorganiza as suas pastas como quiser.

A sala do arquivo é o event store. O correio é um **message broker**, um programa que recebe mensagens de um lado e as
guarda até o outro lado tê-las recebido. O [RabbitMQ](https://www.rabbitmq.com/) é um dos mais conhecidos.

## O que o exemplo faz {#what-the-sample-does}

Os quatro programas se conectam ao mesmo KurrentDB e usam as mesmas classes de
[`LoanApplication.EventSourcing.Shared`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Shared).
O Credit Check lê `LoanRequested` direto do event store e acrescenta `CreditChecked` ao stream do mesmo pedido.

Isso tem vantagens de verdade:

- Há um lugar só para rodar, fazer backup e olhar por dentro.
- A história inteira de um pedido está num stream, em ordem.
- Um passo e o registro dele são uma única gravação. Nada pode ser guardado e não anunciado.
- O KurrentDB guarda uma posição para cada worker, então esperar, tentar de novo e estacionar já vêm junto.

O preço é que os programas ficam amarrados uns aos outros. Uma mudança em `CreditChecked` atinge o Decision Engine e a
aplicação web no mesmo momento. Os quatro são programas separados, mas nesse aspecto são **um sistema só**. Enquanto uma
equipe os muda e faz o deploy deles juntos, tudo bem.

## Sinais de que ele ficou pequeno {#signs-that-you-have-outgrown-it}

- Outra equipe quer ler os seus eventos. Dali em diante, você não pode mudá-los sem perguntar.
- Um sistema precisa saber que algo aconteceu, mas não pode ver todos os dados. Os seus eventos têm nomes, endereços e
  documentos de identidade.
- O outro lado não é escrito em .NET, ou não consegue se conectar ao KurrentDB.
- Você já não ousa mudar um evento, porque não sabe quem o lê.

Volume alto sozinho não está nesta lista. [Mais carga](/pt-BR/beyond/scaling) tem respostas mais simples para isso.

## Os seus eventos e as mensagens deles {#your-events-and-their-messages}

O que você envia para fora não é uma cópia do que você guarda. Os dois têm trabalhos diferentes:

| | Evento guardado | Mensagem para outros |
|---|---|---|
| Exemplo | `LoanApproved` | `LoanApprovedMessage` |
| Escrito para | Os seus próprios programas | Outras equipes |
| Contém | Tudo o que você precisa saber depois | Só o que eles precisam |
| Muda | Quando o seu código precisa | Raramente, e com aviso |
| Dura | Para sempre | Até ser tratada |

Uma mensagem para outros costuma se chamar **evento de integração**. O evento guardado pode ter um `Reason` como "Score of
8 is high enough." O setor de pagamentos não tem nada a ver com o score, então a mensagem o deixa de fora.

## Publique sem perder nada {#publish-without-losing-anything}

O código óbvio acrescenta `LoanApproved` e depois publica a mensagem. Se o programa para entre as duas coisas, o
empréstimo está aprovado e ninguém o paga. Inverta a ordem, e o dinheiro pode sair por uma aprovação que nunca foi
guardada. Isso se chama **problema da escrita dupla**.

A solução é o [outbox transacional](https://microservices.io/patterns/data/transactional-outbox.html). Você grava uma
vez só, e um segundo programa lê o que foi gravado e publica. Com um event store você já tem a primeira metade, porque os
eventos guardados são a lista das coisas a anunciar.

```mermaid
flowchart TB
  A["Decision Engine ou Underwriting"] -- "acrescenta LoanApproved" --> K[("KurrentDB")]
  K -- "$et-LoanApproved" --> P["Publicador<br/>um worker novo"]
  P -- "LoanApprovedMessage" --> B["Message broker"]
  B --> Q1["Fila de Pagamentos"]
  B --> Q2["Fila de Cartas"]
```

::: warning Não foi construído
O publicador, o broker, Pagamentos e Cartas são exemplos. Nenhum deles está no repositório.
:::

O publicador seria muito parecido com o Credit Check: uma assinatura persistente, um handler, um ack. O que importa é a
ordem dentro do handler. Publique primeiro, espere o broker confirmar e só então faça o ack. Se o programa para no meio, o
KurrentDB entrega o evento de novo e a mensagem sai duas vezes.

Então todo receptor precisa saber lidar com uma duplicata. O setor de pagamentos precisa conferir "já paguei o empréstimo
4711?" antes de pagar. Uma entrega que acontece **pelo menos uma vez** é a promessa habitual, tanto aqui quanto com
brokers.

::: details Mais fundo: o que um broker oferece que o KurrentDB não oferece
O KurrentDB tem assinaturas, novas tentativas e estacionamento, então para que um segundo produto? A diferença é quem
manda. Com um broker, cada receptor é dono da sua fila. Ele pode ser lento, estar parado ou ser mal escrito, e quem envia
não percebe. O receptor tem direitos sobre a própria fila e sobre mais nada. Ele não precisa de conexão com o seu banco
de dados, e há clientes para quase toda linguagem.

O que costuma faltar a um broker é a memória. Uma fila esquece uma mensagem depois de tratada, então um receptor novo
começa com a fila vazia. Uma assinatura num event store pode começar do primeiro evento já guardado.
:::

## Quanto custa {#what-it-costs}

Um broker é mais uma coisa para instalar, vigiar, atualizar e proteger. Passa a haver dois lugares onde o trabalho pode
ficar preso: um evento estacionado no KurrentDB e uma mensagem na **fila de dead letters** do broker, a bandeja das
mensagens que ninguém conseguiu tratar. Um atraso entre guardar e receber vira normal. E uma mensagem que outros leem é
uma promessa que você precisa cumprir.

Pague esse preço quando houver de fato um segundo interessado. Quatro programas de uma equipe não são motivo.

## Um projeto que faz isso {#a-project-that-does-this}

O [NCafe](https://fredimachado.github.io/NCafe/pt-BR/) é um exemplo da mesma autoria sobre um café com três serviços. Cada
um tem os seus próprios eventos, eles trocam mensagens pelo RabbitMQ, e um relay publica a partir do event store do jeito
descrito acima. Estas páginas mostram o código:

- [Mensageria com RabbitMQ](https://fredimachado.github.io/NCafe/pt-BR/concepts/messaging)
- [O outbox](https://fredimachado.github.io/NCafe/pt-BR/concepts/outbox)

## O que este projeto acrescentaria primeiro {#what-this-project-would-add-first}

Nada, enquanto continuar sendo um único setor de empréstimos. Se aparecesse um serviço de pagamentos, o primeiro passo
seria escrever `LoanApprovedMessage`, com o id do pedido, o valor e a hora. O publicador e o broker vêm depois disso. A
mensagem é a parte difícil de mudar mais tarde.

## Saiba mais {#learn-more}

- Microservices.io, [Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
- Microsoft, [Asynchronous messaging options](https://learn.microsoft.com/azure/architecture/guide/technology-choices/messaging)
- RabbitMQ, [Reliability guide](https://www.rabbitmq.com/docs/reliability)
