# Mais carga

::: tip Em resumo
O exemplo trata poucos pedidos de cada vez, devagar de propósito para você poder acompanhar. Para tratar mais, dá para
tirar a pausa, rodar várias cópias de um worker e rodar várias cópias da aplicação web. O jeito como o código grava
eventos já torna isso seguro. O primeiro limite de verdade é a aplicação web, que mantém todos os pedidos na memória e lê
todos os eventos de novo a cada início.
:::

## Mais gente na mesa de crédito {#more-clerks-at-the-credit-desk}

Quando as pastas se acumulam na mesa de crédito, o banco pode pedir que a pessoa trabalhe mais rápido ou contratar uma
segunda. Com duas pessoas, cada pasta nova vai para uma delas, nunca para as duas. Isso funciona porque elas não precisam
conversar. Tudo sobre um pedido está na própria pasta dele.

A lista na parede é outra história. Se cada agência do banco quer a sua própria lista, cada uma precisa copiá-la de todas
as pastas, e quanto mais pastas existem, mais demora a cópia de cada manhã.

## Para onde vai o tempo hoje {#where-the-time-goes-today}

Cada worker trata um evento de cada vez e então espera dois segundos:

```csharp
await Task.Delay(TimeSpan.FromSeconds(2), cancellationToken);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

A pausa existe para você conseguir acompanhar um pedido na tela. Ela também define o teto: no máximo 30 pedidos por
minuto para um worker, por mais rápido que seja o computador. Para trabalho de verdade, apague-a.

::: warning Uma pausa maior causaria duplicatas
O KurrentDB envia a um worker até 10 eventos adiantados e espera uma resposta para cada um em até 30 segundos. O último
deles espera pelas pausas anteriores, hoje uns 20 segundos ao todo. Com uma pausa de quatro segundos, esperaria uns 40, e o
KurrentDB o entregaria de novo. A verificação de versão recusa o trabalho repetido, mas cada repetição registra um erro no
log e custa mais uma pausa.
:::

## Várias cópias de um worker {#several-copies-of-a-worker}

Uma [assinatura persistente](/pt-BR/concepts/persistent-subscriptions) é feita para isso. A posição pertence ao grupo no
servidor, não a um programa. Se duas cópias do Credit Check se conectam ao grupo `credit-check`, o KurrentDB dá cada
evento a uma delas, alternando.

```mermaid
flowchart TB
  S["$et-LoanRequested<br/>grupo credit-check"] --> A["Credit Check<br/>cópia 1"]
  S --> B["Credit Check<br/>cópia 2"]
  A --> K[("KurrentDB<br/>loanRequest-…")]
  B --> K
```

Nada no código precisa mudar, a não ser por uma corrida logo no primeiro início. As duas cópias perguntam se o grupo
existe, as duas ouvem não, e as duas tentam criá-lo. A segunda tentativa falha, e aquele programa para. Criar o grupo uma
vez, antes de os workers iniciarem, evita isso.

### E a ordem? {#what-about-the-order}

Com várias cópias, os eventos podem terminar numa ordem diferente da de chegada. Aqui isso não faz mal:

- Cada pedido tem um `LoanRequested` e um `CreditChecked`, então duas cópias nunca trabalham no mesmo passo do mesmo
  pedido, a não ser em entregas repetidas.
- A ordem **dentro** de um pedido está garantida, porque cada gravação diz a versão que espera.
- Entre pedidos, nenhuma ordem é prometida a ninguém. Bob pode receber a resposta antes de Alice.

Se um worker dependesse da ordem, você ia querer que todos os eventos de um pedido fossem para a mesma cópia. O KurrentDB
tem uma [estratégia para isso](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html), chamada
pinned, que escolhe a cópia pelo stream do evento. A documentação dele diz que isso torna os problemas de ordem mais
raros, mas não é garantia.

## Várias cópias da aplicação web {#several-copies-of-the-web-app}

Cada cópia tem a sua própria [assinatura catch-up](/pt-BR/concepts/catch-up-subscriptions), a sua própria posição e a sua
própria lista na memória. Isso funciona sem mudanças no lado da leitura:

- **As listas podem diferir por um momento**, já que uma cópia pode estar um pouco à frente.
- **Decidir continua seguro.** Suponha que dois analistas em duas cópias decidam o mesmo pedido. As duas cópias esperam a
  mesma versão, o KurrentDB aceita uma, e a outra pessoa vê a mensagem de que o pedido mudou.
- **As atualizações ao vivo chegam a todos.** Cada cópia envia aos seus próprios navegadores. Todas as cópias leem todos
  os eventos, então nenhum navegador fica de fora.

O último ponto é incomum. As atualizações ao vivo usam o
[SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction), e várias cópias normalmente precisam de um
**backplane**, um canal compartilhado que repassa cada mensagem a todas as cópias. Aqui, o KurrentDB já faz esse
trabalho. Um backplane enviaria cada atualização uma vez por cópia, então cada navegador a receberia várias vezes.

O que você precisa mesmo é de **sessões fixas** (sticky sessions). O servidor na frente das cópias precisa mandar todas
as requisições de uma conexão do SignalR para a mesma cópia. O
[guia de hospedagem da Microsoft](https://learn.microsoft.com/aspnet/core/signalr/scale) explica as exceções.

## A memória e o início da aplicação web {#the-web-app-s-memory-and-its-start}

Este é o limite que cresce sem nenhum visitante a mais. A aplicação web mantém todos os pedidos já enviados, com o
histórico inteiro de cada um, e `GET /api/applications` manda todos a cada navegador. A cada início ela lê todos os
eventos desde o começo. Um pedido tem três ou quatro eventos, então um milhão de pedidos são até quatro milhões de
eventos antes de a primeira página poder aparecer.

O que costuma ajudar, do menor para o maior:

1. **Envie menos.** Devolva uma página de resultados, e o histórico só quando alguém abre um pedido.
2. **Guarde a lista.** Mantenha o [modelo de leitura](/pt-BR/concepts/read-models) num banco de dados, junto com a posição
   do último evento que ele inclui. Um reinício então continua daquela posição. Em troca, você tem um segundo banco para
   fazer backup, e precisa reconstruí-lo quando a forma dele muda.
3. **Mantenha só o que as pessoas precisam.** Pedidos decididos há mais de um ano podem ir para um arquivo que ninguém
   carrega no início.

::: details Mais fundo: snapshots, e por que eles não ajudam aqui
Um **snapshot** é um estado salvo de um stream, para que um programa possa partir dali em vez de partir do primeiro
evento. Ele ajuda quando streams individuais são longos, como uma conta bancária com milhares de movimentos. Aqui um
stream tem no máximo quatro eventos, então não há o que encurtar. O problema da aplicação web são muitos streams curtos,
e a cura para isso é uma lista guardada com uma posição.
:::

## O próprio KurrentDB {#kurrentdb-itself}

Todos os programas compartilham um KurrentDB. Seriam necessários muito mais pedidos do que um setor de empréstimos vê até
isso importar. Duas coisas valem saber quando você planeja:

- Os streams `$et-…` que os workers leem são feitos por uma **projeção de sistema**. Ela grava um pequeno evento de link a
  mais para cada evento guardado, então o banco tem mais do que os seus próprios eventos. Desde a versão 25.1, o
  KurrentDB também tem
  [índices secundários](https://docs.kurrent.io/server/v26.1/features/indexes/secondary.html). Eles encontram eventos por
  tipo sem os links, mas os workers teriam de assinar de outro jeito para usá-los.
- Um cluster, vários servidores KurrentDB com os mesmos dados, não torna as gravações mais rápidas. Ele serve para
  [continuar disponível](/pt-BR/beyond/backup).

## O que este projeto acrescentaria primeiro {#what-this-project-would-add-first}

1. Tirar a pausa de dois segundos, ou torná-la uma configuração que seja zero fora da demonstração.
2. Criar os grupos de assinatura num lugar só, antes de qualquer worker iniciar.
3. Dividir a lista da API em páginas, e carregar o histórico sob demanda.
4. Mover o modelo de leitura para um banco de dados, mas só quando o início demorar mais do que alguém aceita esperar.

<div class="deeper">

**Para ir mais fundo:** [O que vigiar em produção](/pt-BR/beyond/monitoring) mostra como ver que um worker está ficando
para trás, que é o sinal de que você precisa de algo disto.

</div>

## Saiba mais {#learn-more}

- KurrentDB, [Persistent subscriptions and consumer strategies](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html)
- Microsoft, [SignalR hosting and scaling](https://learn.microsoft.com/aspnet/core/signalr/scale)
- Microsoft, [Competing consumers pattern](https://learn.microsoft.com/azure/architecture/patterns/competing-consumers)
